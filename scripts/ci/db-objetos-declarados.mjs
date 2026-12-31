/**
 * Objetos que as migrations declaram e que `schema_migrations` não prova que existem:
 * agendamentos do pg_cron, tabelas na publicação `supabase_realtime`, índices e CHECKs
 * nomeados. Usado pelo `scripts/db-drift-check.mjs`.
 *
 * Leitura por nome, na ordem das migrations. O que é montado em tempo de execução
 * (format('%I', ...)) ou não tem nome no SQL fica de fora — a checagem não adivinha.
 */

export const CATEGORIAS = ['crons', 'realtime', 'indices', 'checks'];

// Um único padrão para preservar a ordem dos comandos dentro do arquivo.
const COMANDOS = new RegExp(
  [
    String.raw`cron\.schedule(?:_in_database)?\s*\(\s*'(?<cronCria>[^']+)'`,
    String.raw`cron\.unschedule\s*\(\s*'(?<cronTira>[^']+)'`,
    String.raw`cron\.unschedule\s*\(\s*jobid\s*\)[^;]*?jobname\s*(?:=|in\s*\()\s*(?<cronFiltro>'[^']+'(?:\s*,\s*'[^']+')*)`,
    String.raw`alter\s+publication\s+supabase_realtime\s+(?<pubAcao>add|drop)\s+table\s+(?<pubTabelas>(?:(?:only\s+)?[a-z0-9_."]+\s*,\s*)*(?:only\s+)?[a-z0-9_."%]+)`,
    String.raw`create\s+(?:unique\s+)?index\s+(?:concurrently\s+)?(?:if\s+not\s+exists\s+)?(?!on\s)"?(?<idxCria>[a-z_][a-z0-9_]*)"?\s+on\s+(?<idxTabela>(?:only\s+)?[a-z0-9_."]+)`,
    String.raw`drop\s+index\s+(?:concurrently\s+)?(?:if\s+exists\s+)?(?<idxTira>[a-z0-9_."]+(?:\s*,\s*[a-z0-9_."]+)*)`,
    String.raw`alter\s+index\s+(?:if\s+exists\s+)?(?:public\.)?"?(?<idxDe>[a-z0-9_]+)"?\s+rename\s+to\s+"?(?<idxPara>[a-z0-9_]+)"?`,
    String.raw`drop\s+table\s+(?:if\s+exists\s+)?(?<tabTira>[a-z0-9_."]+(?:\s*,\s*[a-z0-9_."]+)*)`,
    String.raw`alter\s+table\s+(?:if\s+exists\s+)?(?<renDe>(?:only\s+)?[a-z0-9_."]+)\s+rename\s+to\s+"?(?<renPara>[a-z0-9_]+)"?`,
    String.raw`drop\s+constraint\s+(?:if\s+exists\s+)?"?(?<ckTira>[a-z0-9_]+)"?`,
    String.raw`constraint\s+"?(?<ckCria>[a-z0-9_]+)"?\s+check\s*\(`,
    String.raw`(?:create|alter)\s+table\s+(?:if\s+(?:not\s+)?exists\s+)?(?<tabAtual>(?:only\s+)?[a-z0-9_."]+)`,
  ].join('|'),
  'gi',
);

/** `public.x`, `"x"` ou `x` → `x`; outro schema → null. */
function nomePublico(ref) {
  const partes = ref.trim().replace(/^only\s+/i, '').replace(/"/g, '').toLowerCase().split('.');
  if (partes.length > 1 && partes[0] !== 'public') return null;
  return partes[partes.length - 1];
}

const semComentarios = (sql) => sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');

/**
 * @param {{ nome: string, sql: string }[]} migrations em ordem de aplicação
 * @returns {{ crons: Set<string>, realtime: Set<string>, indices: Set<string>, checks: Set<string> }}
 *   `checks` como `tabela.constraint`; os demais pelo nome.
 */
export function objetosDeclarados(migrations) {
  const crons = new Set();
  const realtime = new Set();
  const indices = new Map(); // índice -> tabela
  const checks = new Set(); // tabela.constraint

  for (const { sql } of migrations) {
    let tabelaAtual = null;
    for (const m of semComentarios(sql).matchAll(COMANDOS)) {
      const g = m.groups;
      if (g.idxCria) {
        const tabela = nomePublico(g.idxTabela);
        if (tabela) indices.set(g.idxCria.toLowerCase(), tabela);
      } else if (g.cronCria) crons.add(g.cronCria);
      else if (g.cronTira) crons.delete(g.cronTira);
      else if (g.cronFiltro) {
        for (const [, nome] of g.cronFiltro.matchAll(/'([^']+)'/g)) crons.delete(nome);
      } else if (g.pubAcao) {
        for (const ref of g.pubTabelas.split(',')) {
          const nome = nomePublico(ref);
          if (!nome || nome.includes('%')) continue;
          if (g.pubAcao.toLowerCase() === 'add') realtime.add(nome);
          else realtime.delete(nome);
        }
      } else if (g.idxTira) {
        for (const ref of g.idxTira.split(',')) indices.delete(nomePublico(ref));
      } else if (g.idxDe) {
        const de = g.idxDe.toLowerCase();
        if (indices.has(de)) {
          indices.set(g.idxPara.toLowerCase(), indices.get(de));
          indices.delete(de);
        }
      } else if (g.tabTira) {
        for (const ref of g.tabTira.split(',')) {
          const nome = nomePublico(ref);
          realtime.delete(nome);
          for (const [idx, t] of indices) if (t === nome) indices.delete(idx);
          for (const ck of checks) if (ck.startsWith(`${nome}.`)) checks.delete(ck);
        }
      } else if (g.renDe) {
        const de = nomePublico(g.renDe);
        const para = g.renPara.toLowerCase();
        for (const [idx, t] of indices) if (t === de) indices.set(idx, para);
        for (const ck of [...checks]) {
          if (ck.startsWith(`${de}.`)) {
            checks.delete(ck);
            checks.add(`${para}${ck.slice(de.length)}`);
          }
        }
        if (realtime.delete(de)) realtime.add(para);
        tabelaAtual = para;
      } else if (g.ckTira) {
        checks.delete(`${tabelaAtual}.${g.ckTira.toLowerCase()}`);
      } else if (g.ckCria) {
        if (tabelaAtual) checks.add(`${tabelaAtual}.${g.ckCria.toLowerCase()}`);
      } else if (g.tabAtual) {
        tabelaAtual = nomePublico(g.tabAtual);
      }
    }
  }
  return { crons, realtime, indices: new Set(indices.keys()), checks };
}

/** Uma consulta só, `(k, n)`: o que o banco realmente tem em cada categoria. */
export const OBJETOS_SQL = `
  SELECT 'crons' AS k, jobname::text AS n FROM cron.job WHERE jobname IS NOT NULL
  UNION ALL
  SELECT 'realtime', tablename::text FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public'
  UNION ALL
  SELECT 'indices', c.relname::text FROM pg_class c
    JOIN pg_namespace s ON s.oid = c.relnamespace
    WHERE s.nspname = 'public' AND c.relkind IN ('i', 'I')
  UNION ALL
  SELECT 'checks', t.relname || '.' || c.conname FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace s ON s.oid = t.relnamespace
    WHERE s.nspname = 'public' AND c.contype = 'c'
`;

/** O Postgres trunca identificador em 63 caracteres. */
const truncar = (categoria, nome) =>
  categoria === 'indices'
    ? nome.slice(0, 63)
    : categoria === 'checks'
      ? nome.replace(/\.(.{63}).+$/, '.$1')
      : nome;

/**
 * @param {object} p
 * @param {ReturnType<typeof objetosDeclarados>} p.exigidos o que o banco já deveria ter
 *   (migrations sem as que esta PR ainda vai aplicar)
 * @param {ReturnType<typeof objetosDeclarados>} p.doRepo todas as migrations, inclusive as da PR
 * @param {{ k: string, n: string }[]} p.banco linhas de `OBJETOS_SQL`
 * @param {{ faltando: Record<string, string[]>, cronsSemMigration: string[] }} p.baseline dívida
 *   já conhecida: não reprova, mas só pode encolher.
 */
export function compararObjetos({ exigidos, doRepo, banco, baseline }) {
  const falhas = [];
  const resumo = [];
  const resolvidos = [];
  for (const categoria of CATEGORIAS) {
    const noBanco = new Set(banco.filter((r) => r.k === categoria).map((r) => r.n));
    const conhecidos = new Set(baseline.faltando?.[categoria] ?? []);
    const faltam = [...exigidos[categoria]]
      .filter((n) => !noBanco.has(truncar(categoria, n)))
      .sort();
    const novos = faltam.filter((n) => !conhecidos.has(n));
    resolvidos.push(...[...conhecidos].filter((n) => !faltam.includes(n)));
    resumo.push(
      `${categoria}: declarados=${exigidos[categoria].size} faltam no banco=${faltam.length} (dívida conhecida=${faltam.length - novos.length})`,
    );
    if (novos.length) {
      falhas.push(
        `${categoria} declarado(s) em migration e INEXISTENTE(S) no banco: ${novos.slice(0, 20).join(', ')}${novos.length > 20 ? ' …' : ''}`,
      );
    }
  }
  const aceitos = new Set(baseline.cronsSemMigration ?? []);
  // `exigidos` entra junto: a PR que desagenda um cron ainda não rodou no banco.
  const declarados = new Set([...doRepo.crons, ...exigidos.crons]);
  const semMigration = banco
    .filter((r) => r.k === 'crons' && !declarados.has(r.n) && !aceitos.has(r.n))
    .map((r) => r.n)
    .sort();
  if (semMigration.length) {
    falhas.push(`Agendamento(s) no pg_cron sem migration no repo: ${semMigration.join(', ')}`);
  }
  return { falhas, resumo, resolvidos };
}
