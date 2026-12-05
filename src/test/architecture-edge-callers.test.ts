/**
 * Guard arquitetural: nenhuma edge function sem chamador.
 *
 * Contexto (por que este arquivo existe):
 * O achado EDGE-DEAD-01 classificou três functions como mortas — `geo-code`,
 * `pg-net-smoke-test` e `slack-agent-notify`. As três ganharam chamador depois
 * (service no front para as duas primeiras, trigger de banco com `pg_net` para a
 * terceira), então o achado está corrigido. O que NÃO existia era o que impede a
 * próxima nascer sem chamador: a auditoria precisou de um script manual para
 * descobrir aquelas três.
 *
 * Etapa 205 do `docs/qa/04-PLANO.md`. Este guard é o inventário vivo que
 * substitui aquele script: falha no CI, não em produção. Modelo:
 * `src/test/architecture-dual-client.test.ts` (estático, `readFileSync`, sem
 * executar código) — e irmão de `src/test/architecture-dynamic-tables.test.ts`.
 *
 * Function sem chamador não é só código morto: ela continua PUBLICADA e
 * alcançável, com os segredos que lê. `migrate-helper` era exatamente isso, e
 * entregava a `SUPABASE_SERVICE_ROLE_KEY` a quem soubesse um header.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const RAIZ = process.cwd();

/**
 * Receptores de webhook de provedor externo: quem os chama é Bitrix24, OpenClaw,
 * Slack e a Meta/Twilio/Z-API, de fora do repositório. Não existe chamador para
 * encontrar, e por isso cada um é nomeado À MÃO aqui — um guard que aceitasse
 * "sem chamador" por omissão não serviria para nada (`inv/edge.md` §8).
 */
const RECEPTORES_INBOUND: Record<string, string> = {
  'bitrix24-webhook': 'Bitrix24 chama de fora, com assinatura no corpo (application_token)',
  'openclaw-webhook': 'OpenClaw chama de fora, com OPENCLAW_WEBHOOK_SECRET',
  'slack-events-webhook': 'Slack Events API chama de fora',
  'whatsapp-webhook': 'Meta / Twilio / Evolution / Z-API chamam de fora',
};

function pastasDeFunctions(): string[] {
  const dir = resolve(RAIZ, 'supabase/functions');
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('_'))
    .map((e) => e.name)
    .sort();
}

/** Procura o nome em um conjunto de caminhos, com os padrões que valem como chamada. */
function temChamador(nome: string): { ok: boolean; onde: string } {
  // `scripts/edge-validation/` fica FORA da busca de propósito: o
  // `test-exaustivo.cjs` menciona dezenas de functions dentro de um regex gigante,
  // e foi essa linha que fez o inventário hesitar sobre `slack-agent-notify`. Um
  // guard que aceitasse aquele arquivo como prova aprovaria tudo.
  const alvos: Array<[string, string[], string]> = [
    // Front: `invoke('nome')` e `fetch(\`…/functions/v1/nome\`)` — as duas formas
    // existem no repositório; aceitar só a primeira daria falso positivo em
    // `agent-conversational-builder` e `computer-use-execute`.
    [
      'src/',
      ['src/', ':(exclude)src/test/', ':(exclude)src/tests/'],
      `(['"]${nome}['"]|/functions/v1/${nome})`,
    ],
    // Banco: trigger com `pg_net` montando a URL (o caso do `slack-agent-notify`).
    ['supabase/migrations/', ['supabase/migrations/'], `/functions/v1/${nome}`],
    // Outra edge chamando esta.
    ['outra edge', ['supabase/functions/'], `(['"]${nome}['"]|/functions/v1/${nome})`],
    // CI: workflow que dispara a function.
    ['.github/workflows/', ['.github/workflows/'], `(['"]${nome}['"]|/functions/v1/${nome})`],
  ];

  for (const [rotulo, caminhos, padrao] of alvos) {
    let saida = '';
    try {
      saida = execFileSync('git', ['grep', '-lE', padrao, '--', ...caminhos], {
        cwd: RAIZ,
        encoding: 'utf-8',
      });
    } catch {
      // `git grep` sai 1 quando não acha: não é erro.
      saida = '';
    }
    const arquivos = saida
      .split('\n')
      .filter(Boolean)
      .filter((f) => !f.startsWith(`supabase/functions/${nome}/`));
    if (arquivos.length > 0) return { ok: true, onde: `${rotulo} → ${arquivos[0]}` };
  }
  return { ok: false, onde: '' };
}

describe('toda edge function publicada tem quem a chame', () => {
  const pastas = pastasDeFunctions();

  it('a varredura achou as functions (se der zero, o guard virou decoração)', () => {
    expect(pastas.length).toBeGreaterThan(50);
  });

  it('nenhuma function sem chamador e sem justificativa', () => {
    const orfas = pastas
      .filter((n) => !(n in RECEPTORES_INBOUND))
      .filter((n) => !temChamador(n).ok);
    // Nomear o culpado é o ponto: foi a falta disso que deixou `migrate-helper`
    // publicada entregando a service_role.
    expect(
      orfas,
      `edge function sem chamador em src/, migrations, outra edge ou workflow — ` +
        `e fora da lista de receptores inbound: ${orfas.join(', ')}`,
    ).toEqual([]);
  });

  it('a lista de receptores inbound não apodrece', () => {
    // Nome na lista que não é mais pasta = lista desatualizada escondendo órfã.
    const inexistentes = Object.keys(RECEPTORES_INBOUND).filter((n) => !pastas.includes(n));
    expect(
      inexistentes,
      `nome na lista de receptores inbound que não existe mais em supabase/functions/: ${inexistentes.join(', ')}`,
    ).toEqual([]);
  });

  it('cada receptor inbound tem a justificativa escrita', () => {
    for (const [nome, motivo] of Object.entries(RECEPTORES_INBOUND)) {
      expect(motivo.length, `${nome} está na lista sem dizer quem o chama`).toBeGreaterThan(20);
    }
  });

  it('as três do EDGE-DEAD-01 continuam com chamador', () => {
    // Regressão explícita do achado: se qualquer uma voltar a ficar sem chamador,
    // o caso acima também pega, mas aqui a mensagem diz de qual achado se trata.
    for (const nome of ['geo-code', 'pg-net-smoke-test', 'slack-agent-notify']) {
      const r = temChamador(nome);
      expect(r.ok, `${nome} voltou a ficar sem chamador (achado EDGE-DEAD-01)`).toBe(true);
    }
  });

  it('migrate-helper não voltou ao repositório', () => {
    // A function que entregava a SUPABASE_SERVICE_ROLE_KEY a quem mandasse um
    // header. Removida (etapas 001 e 003); este caso impede a volta.
    expect(pastas, 'migrate-helper voltou a supabase/functions/').not.toContain('migrate-helper');
  });
});
