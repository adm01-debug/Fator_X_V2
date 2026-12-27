// deno-lint-ignore-file

// Roda no runtime Deno (edge function) e e importado por teste Vitest.
declare const Deno: { readTextFile(path: URL | string): Promise<string> };

/**
 * Etapa 038 do docs/qa/04-PLANO.md: o cron-executor montava o destino da requisicao
 * a partir de `cron_schedules.target_id` (texto livre, sem CHECK) e mandava a
 * service_role no header. No ramo `edge_function` o host e fixo mas o valor entra
 * no CAMINHO da URL: um `target_id` com `../` desvia a requisicao autenticada para
 * a API REST do proprio projeto, onde a service_role ignora a RLS. No ramo
 * `webhook` o destino e qualquer URL (SSRF, sem credencial).
 *
 * A validacao fica aqui, e nao num CHECK da coluna, porque tambem precisa cobrir as
 * linhas que ja estao gravadas.
 */

/** Nome de edge function valido: minusculas, digitos e hifen. */
const FUNCTION_NAME_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;

/** Faixas de endereco que nunca sao um webhook legitimo de cliente. */
export function isPrivateHost(hostname: string): boolean {
  const h = hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '');
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h === '::1' ||
    h === '::' ||
    h === '0.0.0.0' ||
    h.endsWith('.internal')
  ) {
    return true;
  }
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    return false;
  }
  // IPv6 de loopback/link-local/unique-local (ULA) e IPv4 embutido (`::ffff:a.b.c.d`).
  // Só vale para literal IPv6: sem o `:`, `fcbarcelona.com` era tratado como privado.
  if (h.includes(':') && /^(fe[89ab]|fc|fd|::)/.test(h)) return true;
  return false;
}

/**
 * `true` quando `targetId` e o nome de uma function que o manifesto de deploy
 * conhece. O manifesto e a fonte da verdade versionada (etapa 032); nome fora
 * dele nao pode ser alvo, nem agora nem depois de um rename.
 */
export function isKnownEdgeFunction(
  targetId: string,
  knownFunctions: ReadonlySet<string>,
): boolean {
  return FUNCTION_NAME_RE.test(targetId) && knownFunctions.has(targetId);
}

/**
 * Valida a URL de um agendamento `webhook`. Devolve `null` quando pode seguir.
 */
export function webhookTargetError(rawUrl: string, supabaseUrl: string | undefined): string | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return 'target_id invalido: URL de webhook malformada';
  }
  if (parsed.protocol !== 'https:') {
    return 'target_id invalido: webhook exige https';
  }
  if (parsed.username || parsed.password) {
    return 'target_id invalido: URL de webhook nao pode carregar credencial';
  }
  if (isPrivateHost(parsed.hostname)) {
    return 'target_id invalido: webhook aponta para endereco privado ou de loopback';
  }
  if (supabaseUrl) {
    try {
      if (parsed.hostname.toLowerCase() === new URL(supabaseUrl).hostname.toLowerCase()) {
        return 'target_id invalido: webhook nao pode apontar para o proprio projeto';
      }
    } catch {
      /* SUPABASE_URL malformada: a comparacao de host fica de fora, o resto vale */
    }
  }
  return null;
}

/**
 * Nomes de function conhecidos, lidos do manifesto de deploy.
 */
export async function loadKnownFunctions(
  manifestUrl = new URL('../../deployment-manifest.json', import.meta.url),
): Promise<Set<string>> {
  const raw = await Deno.readTextFile(manifestUrl);
  const parsed = JSON.parse(raw) as { functions?: Array<{ name?: string }> };
  return new Set((parsed.functions ?? []).map((f) => f.name ?? '').filter(Boolean));
}
