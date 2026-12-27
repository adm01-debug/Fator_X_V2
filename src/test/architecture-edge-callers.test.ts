/**
 * Guard: toda edge function precisa provar que alguém a chama.
 *
 * Contexto (por que este arquivo existe):
 * O achado EDGE-DEAD-01 encontrou três functions sem chamador — `geo-code`,
 * `pg-net-smoke-test` e `slack-agent-notify` — e a descoberta foi MANUAL. O
 * inventário precisou de um script descartável para chegar nelas. Nada impedia
 * que a próxima nascesse órfã do mesmo jeito, e uma edge órfã custa deploy,
 * superfície de ataque e manutenção sem entregar nada.
 *
 * O guard cruza "pasta em supabase/functions/" com "alguém invoca este nome",
 * aceitando três provas, todas estáticas e todas auditáveis no repositório:
 *
 *  1. o nome aparece literal em src/ — invocação do front;
 *  2. o nome aparece como `/functions/v1/<nome>` em supabase/migrations/ — cron
 *     via pg_net ou trigger que faz a chamada HTTP;
 *  3. o nome está em RECEPTORES_INBOUND, declarado AQUI com quem o chama. São
 *     endpoints que o provedor externo aciona, então não existe chamador no
 *     repositório — e é justamente por isso que precisam ser nomeados à mão.
 *     Um guard que aceitasse "sem chamador" por omissão não serviria.
 *
 * Duas exclusões deliberadas:
 *  - `_shared` não é function, é biblioteca;
 *  - `scripts/edge-validation/` fica FORA da busca: o
 *    `test-exaustivo.cjs:317` tem um regex gigante que menciona dezenas de
 *    functions, e foi exatamente essa linha que fez o inventário hesitar sobre
 *    `slack-agent-notify`. Procurar ali aprovaria tudo.
 *
 * Drift conhecido: `ESTADO-ATUAL.md` §3 documenta cron agendado no banco que
 * não tem migration. Por isso "existe um cron em produção" NÃO serve de prova
 * aqui — só vale o que está versionado.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(__dirname, '../..');
const FUNCTIONS_DIR = join(ROOT, 'supabase/functions');
const MIGRATIONS_DIR = join(ROOT, 'supabase/migrations');
const SRC_DIR = join(ROOT, 'src');

/**
 * Endpoints acionados pelo provedor externo — não há chamador no repositório.
 * Cada linha nomeia QUEM chama. Acrescentar function aqui é a decisão explícita
 * de aceitá-la como porta de entrada; se ela só deveria ser chamada pelo front,
 * declare o chamador em src/ em vez de listá-la.
 */
const RECEPTORES_INBOUND = new Map<string, string>([
  ['openclaw-webhook', 'OpenClaw posta eventos neste endpoint'],
  ['slack-events-webhook', 'Slack Events API posta eventos aqui'],
  ['eventos-inbox', 'Malha de eventos do kit: DP V3 e Finance postam com HMAC (cota de IA)'],
  ['ia-carteira', 'Servidor de cada sistema pergunta o saldo e informa o consumo de IA, com HMAC'],
  ['eventos-despachante', 'pg_cron chama a cada minuto com x-cron-secret para drenar a outbox'],
  ['whatsapp-webhook', 'Evolution/Meta posta mensagens recebidas aqui'],
]);

function listarFunctions(): string[] {
  return readdirSync(FUNCTIONS_DIR)
    .filter((nome) => nome !== '_shared' && !nome.startsWith('.'))
    .filter((nome) => statSync(join(FUNCTIONS_DIR, nome)).isDirectory())
    .sort();
}

function lerTudo(dir: string, extensoes: string[]): string[] {
  const arquivos: string[] = [];
  const walk = (atual: string) => {
    for (const entrada of readdirSync(atual, { withFileTypes: true })) {
      const caminho = join(atual, entrada.name);
      if (entrada.isDirectory()) {
        if (entrada.name === 'node_modules') continue;
        walk(caminho);
        continue;
      }
      if (extensoes.some((ext) => entrada.name.endsWith(ext))) arquivos.push(caminho);
    }
  };
  walk(dir);
  return arquivos;
}

const SRC_CONTEUDO = lerTudo(SRC_DIR, ['.ts', '.tsx'])
  .filter((f) => !f.endsWith('.test.ts') && !f.endsWith('.test.tsx'))
  .map((f) => readFileSync(f, 'utf8'))
  .join('\n');

const SQL_CONTEUDO = lerTudo(MIGRATIONS_DIR, ['.sql'])
  .map((f) => readFileSync(f, 'utf8'))
  .join('\n');

function temChamador(nome: string): boolean {
  if (RECEPTORES_INBOUND.has(nome)) return true;
  // Nome entre aspas: `invoke('nome')`, chave de mapa, constante.
  if (new RegExp(`['"\`]${nome}['"\`]`).test(SRC_CONTEUDO)) return true;
  // URL montada na mão: `fetch(\`${url}/functions/v1/nome\`)` — é como
  // ConversationalBuilder e ComputerUsePage chamam, sem passar pelo client.
  if (SRC_CONTEUDO.includes(`/functions/v1/${nome}`)) return true;
  if (SQL_CONTEUDO.includes(`/functions/v1/${nome}`)) return true;
  return false;
}

describe('architecture — toda edge function tem chamador provado no repositório', () => {
  const functions = listarFunctions();

  it('encontra as functions no disco', () => {
    expect(functions.length).toBeGreaterThan(80);
  });

  it('nenhuma function fica órfã (as três do EDGE-DEAD-01 incluídas)', () => {
    const orfas = functions.filter((nome) => !temChamador(nome));
    expect(
      orfas,
      `Function sem chamador: ${orfas.join(', ')}. Declare a invocação em src/, agende em supabase/migrations/ ` +
        `com /functions/v1/<nome>, ou registre em RECEPTORES_INBOUND dizendo quem a aciona.`,
    ).toEqual([]);
  });

  it('as três do EDGE-DEAD-01 continuam tendo chamador', () => {
    for (const nome of ['geo-code', 'pg-net-smoke-test', 'slack-agent-notify']) {
      expect(functions, `${nome} sumiu de supabase/functions/`).toContain(nome);
      expect(temChamador(nome), `${nome} perdeu o chamador`).toBe(true);
    }
  });

  it('todo receptor inbound declarado existe de fato', () => {
    for (const nome of RECEPTORES_INBOUND.keys()) {
      expect(functions, `RECEPTORES_INBOUND lista ${nome}, que não existe`).toContain(nome);
    }
  });

  it('scripts/edge-validation/ não conta como chamador', () => {
    // O regex gigante do test-exaustivo menciona functions que ele não chama —
    // foi ele que fez o inventário hesitar sobre `slack-agent-notify`.
    const validacao = join(ROOT, 'scripts/edge-validation');
    const exaustivo = readFileSync(join(validacao, 'test-exaustivo.cjs'), 'utf8');
    expect(exaustivo).toMatch(/functions/);
    // Guarda-corpo: se alguém trocar a busca para ler scripts/, este teste
    // deixa de fazer sentido e precisa ser reescrito junto.
    expect(SRC_DIR.includes('scripts')).toBe(false);
  });
});
