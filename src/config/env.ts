import { logger } from '@/lib/logger';
/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — Environment Validation
 * ═══════════════════════════════════════════════════════════════
 * Diz, no boot, quais `VITE_*` obrigatórias faltam — sem derrubar o app.
 *
 * Antes este módulo rodava `validateEnv()` no load e **lançava**, por isso nunca
 * pôde ser importado: derrubar o boot contradiz o modo de degradação de
 * `src/integrations/supabase/client.ts:5-9`, que cai em `https://placeholder.supabase.co`
 * e expõe `isSupabaseConfigured` para a UI seguir sem Supabase. O resultado era o pior
 * dos dois mundos: ninguém validava nada e uma `VITE_SUPABASE_URL` errada no Vercel
 * virava app em branco, sem uma linha de log dizendo o motivo.
 *
 * Agora nada é lançado: `reportEnvStatus()` registra a lista exata de variáveis que
 * faltam (em produção também, `logger.error` passa o `MIN_LEVEL` de `logger.ts:15`) e
 * devolve essa lista. O par obrigatório é o mesmo que `client.ts:9` consulta.
 */

export interface EnvConfig {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_PROJECT_ID: string;
}

/** Projeto oficial (`supabase/config.toml:1`), usado quando a env var não vem. */
export const DEFAULT_SUPABASE_PROJECT_ID = 'qdlnzopxrlsoljcrcmzv';

/** Sem estas duas o app roda em modo degradado (`isSupabaseConfigured === false`). */
export const REQUIRED_ENV_VARS = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY'] as const;

function readEnvVar(key: string): string {
  const value = import.meta.env[key] as string | undefined;
  return typeof value === 'string' ? value.trim() : '';
}

/** Nomes das obrigatórias ausentes ou vazias. Lista vazia = configuração completa. */
export function missingEnvVars(): string[] {
  return REQUIRED_ENV_VARS.filter((key) => readEnvVar(key) === '');
}

/** Config lida do ambiente. Campo vazio significa variável ausente — nada é lançado. */
export const env: EnvConfig = {
  SUPABASE_URL: readEnvVar('VITE_SUPABASE_URL'),
  SUPABASE_ANON_KEY: readEnvVar('VITE_SUPABASE_PUBLISHABLE_KEY'),
  SUPABASE_PROJECT_ID: readEnvVar('VITE_SUPABASE_PROJECT_ID') || DEFAULT_SUPABASE_PROJECT_ID,
};

/** `true` quando as duas obrigatórias existem — mesmo critério de `client.ts:9`. */
export const isEnvValid = missingEnvVars().length === 0;

/**
 * Registra uma vez, no boot, as variáveis que faltam, e devolve a lista.
 * Não lança: o app segue em modo degradado, mas com o motivo no log.
 */
export function reportEnvStatus(): string[] {
  const faltando = missingEnvVars();
  if (faltando.length > 0) {
    logger.error('Configuração de ambiente incompleta: o app vai rodar em modo degradado', {
      faltando,
      efeito:
        'supabase/client.ts usa URL e chave de placeholder; login e qualquer leitura do banco falham',
      onde: 'Variáveis de ambiente do projeto na Vercel (ou .env local)',
    });
  }
  return faltando;
}

/** Check if running in development mode */
export const isDev = import.meta.env.DEV;

/** Check if running in production mode */
export const isProd = import.meta.env.PROD;
