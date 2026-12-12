#!/usr/bin/env node
/**
 * Sincroniza os alertas abertos do Dependabot para `vulnerability_findings`.
 *
 * A tela /security/vulnerabilities le essa tabela, mas nada nunca escreveu
 * nela: 0 linhas com 19 alertas abertos no GitHub. O fluxo estava pela
 * metade -- UI pronta, alimentador inexistente.
 *
 * Escreve pela API REST do Supabase (PostgREST) com `service_role`, e nao
 * pela Management API: o token da Management API respondia
 * `403 Your account does not have the necessary privileges` em toda execucao,
 * porque ele nao e admin do projeto. A `service_role` bypassa a RLS e e o
 * caminho server-side documentado para escrita.
 *
 * Nunca apaga o que ja existe: alerta que sumiu do GitHub continua na tabela
 * para preservar o historico de MTTR que a tela calcula. Alerta que ja esta
 * `open`/`acknowledged`/`accepted_risk` nao e inserido de novo (o cron diario
 * nao pode duplicar a mesma CVE todos os dias); alerta marcado como `fixed`
 * na tela nao volta para `open`.
 *
 * Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GH_TOKEN, GITHUB_REPOSITORY
 * Optional: DRY_RUN=1 imprime o payload e nao escreve nada.
 */

import { execFileSync } from 'node:child_process';

const url = (process.env.SUPABASE_URL ?? '').replace(/\/$/, '');
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const repo = process.env.GITHUB_REPOSITORY;
const dryRun = process.env.DRY_RUN === '1';

export function validarAmbiente(env = process.env) {
  const faltando = [];
  if (!env.GITHUB_REPOSITORY) faltando.push('GITHUB_REPOSITORY');
  if (env.DRY_RUN !== '1') {
    if (!env.SUPABASE_URL) faltando.push('SUPABASE_URL');
    if (!env.SUPABASE_SERVICE_ROLE_KEY) faltando.push('SUPABASE_SERVICE_ROLE_KEY');
  }
  return faltando;
}

const rest = `${url}/rest/v1`;
const headers = {
  apikey: key,
  Authorization: `Bearer ${key}`,
  'Content-Type': 'application/json',
};

async function restRequest(path, init = {}) {
  const res = await fetch(`${rest}/${path}`, {
    ...init,
    headers: { ...headers, ...(init.headers ?? {}) },
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`PostgREST ${res.status} em ${path}: ${text.slice(0, 800)}`);
  }
  return text ? JSON.parse(text) : [];
}

function readAlerts() {
  // `-f` codifica a query string; sem -X GET o gh enviaria POST (404).
  const raw = execFileSync(
    'gh',
    [
      'api',
      '-X',
      'GET',
      `repos/${repo}/dependabot/alerts`,
      '-f',
      'state=open',
      '-f',
      'per_page=100',
    ],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
  );
  return JSON.parse(raw);
}

// O GitHub chama a faixa intermediaria de `moderate`; a tabela `vulnerability_findings`
// usa `medium` (CHECK de `20260418125950`). Sem a traducao, a linha inteira era recusada
// pelo banco e o lote de alertas moderados nunca chegava na tela.
const SEVERIDADE_DA_TABELA = {
  low: 'low',
  medium: 'medium',
  moderate: 'medium',
  high: 'high',
  critical: 'critical',
};

/** Converte um alerta do Dependabot na linha de `vulnerability_findings`. */
export function mapearAlerta(alerta) {
  const adv = alerta.security_advisory ?? {};
  const vuln = alerta.security_vulnerability ?? {};
  const pkg = alerta.dependency?.package ?? {};
  return {
    cve_id: adv.cve_id || adv.ghsa_id || `dependabot-${alerta.number}`,
    package_name: pkg.name ?? null,
    package_version: vuln.vulnerable_version_range ?? null,
    severity: SEVERIDADE_DA_TABELA[adv.severity] ?? null,
    cvss_score:
      adv.cvss?.score ??
      adv.cvss_severities?.cvss_v3?.score ??
      adv.cvss_severities?.cvss_v4?.score ??
      null,
    summary: adv.summary ?? null,
    fixed_version: vuln.first_patched_version?.identifier ?? null,
    reference_url: alerta.html_url ?? null,
    metadata: {
      ghsa: adv.ghsa_id ?? null,
      ecosystem: pkg.ecosystem ?? null,
      alert_number: alerta.number,
      cwes: adv.cwes ?? [],
      source: 'dependabot',
    },
  };
}

/** Remove CVEs ja registradas e repeticoes dentro do proprio payload. */
export function filtrarNovos(linhas, cveIdsExistentes) {
  const vistos = new Set();
  return linhas.filter((linha) => {
    if (cveIdsExistentes.has(linha.cve_id) || vistos.has(linha.cve_id)) return false;
    vistos.add(linha.cve_id);
    return true;
  });
}

/** Status que a tabela aceita como "ainda aberto" (CHECK de 20260418125950). */
const STATUS_ABERTOS = 'in.(open,acknowledged,accepted_risk)';

/**
 * Ids de findings do Dependabot que o GitHub nao lista mais como abertos.
 *
 * O job so sabia inserir: alerta fechado no GitHub continuava `open` na tela para
 * sempre. Medido em 12/12 na tabela real: 166 linhas `open` para 18 CVE distintos e
 * 0 alerta aberto no GitHub -- a tela /security/vulnerabilities mostrava 166
 * vulnerabilidades inexistentes. Um achado sem `alert_number` (outra fonte) nunca
 * entra aqui: quem o fecha e o scanner que o criou.
 */
export function calcularResolvidos(existentesAbertos, numerosAbertos) {
  const abertos = new Set(numerosAbertos);
  return (existentesAbertos ?? [])
    .filter((linha) => {
      const meta = linha?.metadata ?? {};
      if (meta.source && meta.source !== 'dependabot') return false;
      const numero = meta.alert_number;
      if (typeof numero !== 'number') return false;
      return !abertos.has(numero);
    })
    .map((linha) => linha.id);
}

/** Ids em lotes, para nao estourar o limite de tamanho de URL do PostgREST. */
export function emLotes(itens, tamanho = 80) {
  const lotes = [];
  for (let i = 0; i < (itens ?? []).length; i += tamanho) {
    lotes.push(itens.slice(i, i + tamanho));
  }
  return lotes;
}

async function main() {
  const faltando = validarAmbiente();
  if (faltando.length > 0) {
    console.error(`::error::Variavel de ambiente ausente: ${faltando.join(', ')}`);
    process.exit(1);
  }

  const alertas = readAlerts();
  console.log(`Alertas abertos no GitHub: ${alertas.length}`);

  const linhas = alertas.map(mapearAlerta);

  if (dryRun) {
    console.log('DRY_RUN: payload que seria gravado:', JSON.stringify(linhas, null, 2));
    return;
  }

  const workspaces = await restRequest(
    'workspaces?select=id,owner_id&order=created_at.asc&limit=1',
  );
  if (workspaces.length === 0) {
    console.error('::error::Nenhuma workspace encontrada.');
    process.exit(1);
  }
  const { id: workspaceId, owner_id: ownerId } = workspaces[0];
  if (!ownerId) {
    console.error(
      `::error::Workspace ${workspaceId} sem owner_id; sbom_snapshots.generated_by e NOT NULL.`,
    );
    process.exit(1);
  }

  const existentes = await restRequest(
    `vulnerability_findings?select=cve_id&workspace_id=eq.${workspaceId}&status=${STATUS_ABERTOS}`,
  );
  const novos = filtrarNovos(linhas, new Set(existentes.map((e) => e.cve_id)));
  console.log(`Novos para gravar: ${novos.length} de ${linhas.length}`);

  // A reconciliacao roda mesmo quando nao ha nada para inserir: e exatamente o caso
  // "todos os alertas foram corrigidos", em que a tela precisa parar de mostrar
  // findings que o GitHub ja fechou.
  if (novos.length === 0) {
    console.log('Todos os alertas abertos ja estao registrados.');
  } else {
    const [snapshot] = await restRequest('sbom_snapshots?select=id', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        workspace_id: workspaceId,
        name: `Dependabot ${new Date().toISOString().slice(0, 10)}`,
        format: 'cyclonedx',
        source: 'dependabot',
        total_components: novos.length,
        generated_by: ownerId,
      }),
    });
    console.log(`Snapshot ${snapshot.id} criado (workspace ${workspaceId})`);

    await restRequest('vulnerability_findings', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(
        novos.map((linha) => ({
          ...linha,
          workspace_id: workspaceId,
          snapshot_id: snapshot.id,
          status: 'open',
          discovered_at: new Date().toISOString(),
        })),
      ),
    });
  }

  const numerosAbertos = linhas.map((linha) => linha.metadata.alert_number);
  const existentesAbertos = await restRequest(
    `vulnerability_findings?select=id,metadata&workspace_id=eq.${workspaceId}&status=${STATUS_ABERTOS}`,
  );
  const resolvidos = calcularResolvidos(existentesAbertos, numerosAbertos);
  for (const lote of emLotes(resolvidos)) {
    await restRequest(`vulnerability_findings?id=in.(${lote.join(',')})`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ status: 'fixed', resolved_at: new Date().toISOString() }),
    });
  }
  if (resolvidos.length > 0) {
    console.log(`Findings marcados como fixed (alerta fechado no GitHub): ${resolvidos.length}`);
  }

  const atual = await restRequest(
    `vulnerability_findings?select=status&workspace_id=eq.${workspaceId}`,
  );
  const resumo = atual.reduce((acc, linha) => {
    acc[linha.status] = (acc[linha.status] ?? 0) + 1;
    return acc;
  }, {});
  console.log('Estado apos a sincronizacao:', JSON.stringify(resumo));
}

if (process.argv[1] && process.argv[1].endsWith('sync-dependabot-findings.mjs')) {
  main().catch((e) => {
    console.error(`::error::${e.message}`);
    process.exit(1);
  });
}
