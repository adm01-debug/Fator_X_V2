#!/usr/bin/env node
/**
 * Etapa 032 do `docs/qa/04-PLANO.md` (SEC-02).
 *
 * O guard existente (`generate-manifest.mjs --check`) compara o manifesto com o
 * `config.toml` e o diretório — dois documentos declarativos. Ele ficou verde o
 * tempo todo enquanto o deploy publicava as 89 edges com `--no-verify-jwt`, e
 * ficou verde depois, quando a publicação passou a divergir do manifesto em uma
 * edge. Documento não é deploy: este guard pergunta ao provedor o estado real.
 *
 * Medição de 04/12/2026 que motivou a etapa: `slack-dlq-retry` está publicada
 * com `verify_jwt = false` e o manifesto pede `true`. O job do pg_cron chama a
 * edge sem bearer e ela responde `{processed:0}`; se a edge fosse republicada no
 * modo do manifesto, o mesmo job passaria a levar 401 e a fila de Slack pararia
 * de drenar em silêncio.
 *
 * Sai 0 quando a lista de funções do projeto é exatamente a do manifesto e o
 * `verify_jwt` de cada uma confere. Sai 1 com a divergência nomeada.
 *
 * Requer SUPABASE_ACCESS_TOKEN (Management API). Sem a variável, o exit code é
 * 2 — "não verificado", que não é o mesmo que "ok".
 */
const PROJECT_REF = 'qdlnzopxrlsoljcrcmzv';
const MANIFEST = 'supabase/deployment-manifest.json';

function token() {
  return process.env.SUPABASE_ACCESS_TOKEN?.trim() || '';
}

export async function buscarFuncoesRemotas(fetchImpl, accessToken, projectRef = PROJECT_REF) {
  const resposta = await fetchImpl(`https://api.supabase.com/v1/projects/${projectRef}/functions`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!resposta.ok) {
    throw new Error(`Management API respondeu ${resposta.status} ao listar as funções`);
  }
  return resposta.json();
}

/**
 * Compara o manifesto com o inventário remoto. Puro: recebe os dois lados e devolve
 * os problemas, para o teste rodar sem rede.
 */
export function compararComRemoto(manifest, remoto) {
  const problemas = [];
  const porNome = new Map();
  for (const linha of remoto) porNome.set(linha.slug, linha);

  const esperadas = new Set(manifest.functions.map((f) => f.name));
  const legado = new Set(manifest.legacy_unmanaged_functions ?? []);
  const orfas = new Set(manifest.orphan_allowlist ?? []);

  for (const nome of esperadas) {
    if (!porNome.has(nome)) problemas.push(`${nome}: está no manifesto e não existe no projeto`);
  }
  for (const nome of porNome.keys()) {
    if (!esperadas.has(nome) && !legado.has(nome) && !orfas.has(nome)) {
      problemas.push(`${nome}: existe no projeto e não está no manifesto (o deploy não a publica)`);
    }
  }
  for (const esperada of manifest.functions) {
    const remota = porNome.get(esperada.name);
    if (!remota) continue;
    if (remota.verify_jwt !== esperada.verify_jwt) {
      problemas.push(
        `${esperada.name}: verify_jwt publicado é ${remota.verify_jwt} e o manifesto pede ${esperada.verify_jwt}`,
      );
    }
    if (remota.status !== undefined && remota.status !== 'ACTIVE') {
      problemas.push(`${esperada.name}: status remoto é ${remota.status}`);
    }
  }
  return problemas;
}

async function main() {
  const { readFile } = await import('node:fs/promises');
  const manifest = JSON.parse(await readFile(MANIFEST, 'utf8'));

  const accessToken = token();
  if (!accessToken) {
    console.error('::error::SUPABASE_ACCESS_TOKEN ausente — o deploy real não foi verificado');
    return 2;
  }

  let remoto;
  try {
    remoto = await buscarFuncoesRemotas(fetch, accessToken, manifest.project_ref ?? PROJECT_REF);
  } catch (erro) {
    console.error(`::error::${erro.message}`);
    return 2;
  }

  const problemas = compararComRemoto(manifest, remoto);
  if (problemas.length > 0) {
    for (const p of problemas) console.error(`::error::${p}`);
    console.error(
      `::error::${problemas.length} divergência(s) entre ${MANIFEST} e o projeto ${manifest.project_ref}`,
    );
    return 1;
  }
  console.log(
    `✓ deploy real confere: ${manifest.functions.length} edges, verify_jwt igual ao manifesto`,
  );
  return 0;
}

if (process.argv[1] && process.argv[1].endsWith('check-remote-deploy.mjs')) {
  main().then((code) => process.exit(code));
}
