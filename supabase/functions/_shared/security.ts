/**
 * Nexus Agents Studio — Security Utilities
 * 
 * Provides:
 * - Constant-time string comparison (timing attack prevention)
 * - HMAC signature validation (raw body)
 * - CIDR-based IP allowlisting
 * - PII redaction for logging
 */

import { timingSafeEqual } from "https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts";

/**
 * Constant-time string comparison to prevent timing attacks.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  if (aBytes.length !== bBytes.length) {
    // Still do comparison to avoid length-based timing leak
    const dummy = new Uint8Array(32);
    timingSafeEqual(dummy, dummy);
    return false;
  }
  return timingSafeEqual(aBytes, bBytes);
}

/**
 * Verify HMAC signature using raw request body.
 */
export async function verifyHmacSignature(
  rawBody: string | Uint8Array,
  signature: string,
  secret: string,
  algorithm: 'SHA-256' | 'SHA-1' = 'SHA-256'
): Promise<boolean> {
  if (!signature || !secret) return false;
  
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: algorithm },
      false,
      ['sign']
    );
    
    const bodyBytes = typeof rawBody === 'string' 
      ? new TextEncoder().encode(rawBody) 
      : rawBody;
    
    const signatureBuffer = await crypto.subtle.sign(
      'HMAC',
      key,
      bodyBytes as unknown as BufferSource
    );
    const computed = Array.from(new Uint8Array(signatureBuffer))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
    
    const cleanSignature = signature.replace(/^sha(256|1)=/, '').toLowerCase();
    
    return constantTimeEqual(computed, cleanSignature);
  } catch (err) {
    console.error('[security] HMAC verification error:', err);
    return false;
  }
}

/**
 * Check if an IP address is within any of the allowed CIDR ranges.
 */
export function isIpInCidrRange(ip: string, cidrRanges: string[]): boolean {
  if (!ip || cidrRanges.length === 0) return false;
  
  const ipToInt = (ipStr: string): number => {
    const parts = ipStr.split('.').map(Number);
    if (parts.length !== 4 || parts.some(p => isNaN(p) || p < 0 || p > 255)) return -1;
    return (parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3];
  };
  
  const ipInt = ipToInt(ip);
  if (ipInt === -1) return false;
  
  for (const cidr of cidrRanges) {
    const [range, bits] = cidr.split('/');
    const rangeInt = ipToInt(range);
    if (rangeInt === -1) continue;
    
    const mask = bits ? (-1 << (32 - parseInt(bits, 10))) >>> 0 : 0xFFFFFFFF;
    if ((ipInt & mask) === (rangeInt & mask)) return true;
  }
  
  return false;
}

export const KNOWN_WEBHOOK_CIDRS = [
  '3.217.0.0/16',
  '52.0.0.0/8',
  '54.0.0.0/8',
  '18.0.0.0/8',
  '127.0.0.1/32',
  '10.0.0.0/8',
];

/**
 * Redact PII from strings for safe logging.
 */
export function redactPII(input: string): string {
  if (!input || typeof input !== 'string') return input;
  
  return input
    .replace(/([a-zA-Z0-9._%+-]{2})[a-zA-Z0-9._%+-]*@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g, '$1***@$2')
    .replace(/(\+?\d{1,3}[-.\s]?)?\(?\d{2,3}\)?[-.\s]?\d{4,5}[-.\s]?\d{4}/g, (m) => `***${m.slice(-4)}`)
    .replace(/\d{3}\.\d{3}\.(\d{3}-\d{2})/g, '***.***.***-$1')
    .replace(/\d{2}\.\d{3}\.\d{3}\/(\d{4}-\d{2})/g, '**.***.***/$1')
    .replace(/\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?(\d{4})\b/g, '****-****-****-$1')
    .replace(/eyJ[a-zA-Z0-9_-]+\.eyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/g, '[JWT_REDACTED]')
    .replace(/\b[a-zA-Z0-9]{32,}\b/g, '[TOKEN_REDACTED]');
}

/**
 * Redact PII from objects recursively.
 */
export function redactPIIFromObject(obj: unknown): unknown {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj === 'string') return redactPII(obj);
  if (Array.isArray(obj)) return obj.map(redactPIIFromObject);
  if (typeof obj === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      const sensitiveKeys = ['password', 'secret', 'token', 'apikey', 'api_key', 'authorization', 'credit_card', 'cvv'];
      if (sensitiveKeys.some(k => key.toLowerCase().includes(k))) {
        result[key] = '[REDACTED]';
      } else {
        result[key] = redactPIIFromObject(value);
      }
    }
    return result;
  }
  return obj;
}

/**
 * Extract client IP from request headers.
 */
export function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return req.headers.get('x-real-ip') || req.headers.get('cf-connecting-ip') || 'unknown';
}

/**
 * Barra segredo que veio no TEXTO do cliente: credencial de outro sistema, chave de API,
 * token de bot, senha de banco, cabecalho de autorizacao ou chave privada.
 *
 * Motivo (E101): senha, chave e segredo saem do texto antes de chamar o modelo.
 * Nome, CPF, telefone e e-mail ficam reais (decisao D21): o atendimento precisa do dado
 * real, e a mascara desses ja existe no Zapp, no DP e no Singu.
 *
 * O que sobra e `[SEGREDO BARRADO]`: o modelo nao precisa ver o tamanho do segredo.
 */
/** Marca ?nica de toda troca; tamb?m serve para n?o reprocessar o que j? foi mascarado. */
const MARCA_SEGREDO = '[SEGREDO BARRADO';

const PADROES_SEGREDO: { nome: string; padrao: RegExp; troca: string }[] = [
  // Chave privada inteira (bloco PEM), de qualquer tipo.
  {
    nome: 'chave_privada',
    padrao: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
    troca: '[SEGREDO BARRADO: chave privada]',
  },
  // Cabeçalho de autorização com esquema: "Authorization: Bearer eyJ...", "Basic dXNlcjo=".
  {
    nome: 'autorizacao',
    padrao: /\b(Bearer|Basic|Digest|Token)\s+[A-Za-z0-9._~+/=-]{8,}/g,
    troca: '$1 [SEGREDO BARRADO]',
  },
  // Chaves de provedor conhecido — formato fixo, pouca chance de falso positivo.
  {
    nome: 'chave_provedor',
    padrao:
      /\b(sk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,}|sk_live_[A-Za-z0-9]{16,}|rk_live_[A-Za-z0-9]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[abposr]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|hf_[A-Za-z0-9]{30,}|GOCSPX-[A-Za-z0-9_-]{10,}|glpat-[A-Za-z0-9_-]{20,}|npm_[A-Za-z0-9]{36})\b/g,
    troca: '[SEGREDO BARRADO: chave de API]',
  },
  // Token do WhatsApp/Evolution e JWT completo (o redact de log já trata o JWT).
  {
    nome: 'jwt',
    padrao: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
    troca: '[SEGREDO BARRADO: token]',
  },
  // "password=..." / "senha: ..." / "api_key=" direto no rotulo. Os dois padroes vem
  // antes de jwt/chave_provedor para o valor inteiro sair mascarado.
  {
    nome: 'atribuicao',
    padrao:
      /\b(senha|password|passwd|pwd|secret|segredo|api[_-]?key|apikey|access[_-]?token|auth[_-]?token|client[_-]?secret|connection[_-]?string)\b\s*[:=]\s*["']?([^\s"',;]+)["']?/gi,
    troca: '$1=[SEGREDO BARRADO]',
  },
  // Rotulo seguido de palavras curtas antes do separador ("Senha do banco: xxx").
  {
    nome: 'atribuicao',
    padrao:
      /\b(senha|password|passwd|pwd|secret|segredo|api[_-]?key|apikey|access[_-]?token|auth[_-]?token|client[_-]?secret|connection[_-]?string)\b(?:\s+(?:do|da|de)(?:\s+[a-z]+)?|\s+[a-z][a-z0-9_-]{0,12}){0,2}?\s*[:=]\s*["']?([^\s"',;]+)["']?/gi,
    troca: '$1=[SEGREDO BARRADO]',
  },
  // Senha dentro de endereço de banco: postgresql://usuario:SENHA@host/db
  {
    nome: 'senha_de_endereco',
    padrao: /\b([a-z][a-z0-9+.-]*:\/\/[^\s:/@]+):[^\s@/]+@/gi,
    troca: '$1:[SEGREDO BARRADO]@',
  },
];

export type AchadoSegredo = { nome: string; vezes: number };

export type TextoSemSegredo = {
  /** O texto que pode seguir para o modelo. */
  texto: string;
  /** Quantas trocas foram feitas, por tipo de segredo. */
  achados: AchadoSegredo[];
  /** Se alguma troca foi feita. */
  barrou: boolean;
};

/**
 * Tira do texto a senha, a chave e o segredo que o cliente escreveu, deixando o
 * dado de identificação dele (nome, documento, telefone, e-mail) como está.
 *
 * Determinístico e sem rede: pode rodar antes de toda chamada de modelo.
 * Não julgue "seguro" pelo resultado: se `barrou`, o atendimento deve ver o aviso.
 */
export function barrarSegredos(texto: string): TextoSemSegredo {
  if (!texto || typeof texto !== 'string') {
    return { texto: texto ?? '', achados: [], barrou: false };
  }
  let saida = texto;
  const contagem = new Map<string, number>();
  for (const { nome, padrao, troca } of PADROES_SEGREDO) {
    // RegExp com `g` guarda o ?ltimo ?ndice entre chamadas: zerar antes de cada uso.
    padrao.lastIndex = 0;
    // A troca roda s? sobre o texto puro, nunca sobre a marca j? aplicada ("[SEGREDO
    // BARRADO]"): assim o pr?ximo padr?o n?o rel? a marca como se fosse valor.
    saida = saida
      .split(MARCA_SEGREDO)
      .map((trecho, i) => {
        if (i % 2 === 1) return trecho;
        return trecho.replace(padrao, (...args) => {
          contagem.set(nome, (contagem.get(nome) ?? 0) + 1);
          return typeof troca === 'string' ? troca.replace('$1', String(args[1] ?? '')) : troca;
        });
      })
      .join(MARCA_SEGREDO);
  }
  const achados = [...contagem].map(([nome, vezes]) => ({ nome, vezes }));
  return { texto: saida, achados, barrou: achados.length > 0 };
}
