import { logger } from '@/lib/logger';
/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — Environment Validation
 * ═══════════════════════════════════════════════════════════════
 * Validates all required VITE_* env vars at startup.
 * Fails fast with clear error messages instead of runtime crashes.
 */

interface EnvConfig {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_PROJECT_ID: string;
}

function getEnvVar(key: string, fallback?: string): string {
  const value = import.meta.env[key] as string | undefined;
  if (value) return value;
  if (fallback !== undefined) return fallback;
  throw new Error(`Missing required environment variable: ${key}`);
}

const OBRIGATORIAS = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY'] as const;

/**
 * Nomes das VITE_* obrigatorias que estao vazias.
 *
 * Le `import.meta.env` na hora da chamada (nao no import) para que a checagem
 * funcione no boot, em teste e depois de trocar variavel — e para importar este
 * modulo nunca lancar, o que derrubava a tela antes de qualquer mensagem util.
 */
export function missingEnvVars(): string[] {
  return OBRIGATORIAS.filter((chave) => !import.meta.env[chave]);
}

/**
 * `false` quando falta alguma VITE_* obrigatoria no boot. Nao lanca.
 *
 * Valor, nao funcao: o consumidor testa direto (`if (!isEnvValid)`) e o boot do
 * modulo nao pode lancar por causa de uma variavel ausente.
 */
export const isEnvValid: boolean = missingEnvVars().length === 0;

/**
 * Reporta no log o que falta e devolve a lista.
 *
 * Chamada no boot (`main.tsx`) antes de montar o React: sem env valida a tela
 * renderizava um erro generico de rede; agora o log diz qual variavel falta.
 */
export function reportEnvStatus(): string[] {
  const faltando = missingEnvVars();
  if (faltando.length > 0) {
    logger.error('[env] Variaveis obrigatorias ausentes:', faltando.join(', '));
    logger.error('   Confira o .env ou as variaveis do ambiente de deploy.');
  }
  return faltando;
}

function validateEnv(): EnvConfig {
  try {
    return {
      SUPABASE_URL: getEnvVar('VITE_SUPABASE_URL'),
      SUPABASE_ANON_KEY: getEnvVar('VITE_SUPABASE_PUBLISHABLE_KEY'),
      SUPABASE_PROJECT_ID: getEnvVar('VITE_SUPABASE_PROJECT_ID', 'qdlnzopxrlsoljcrcmzv'),
    };
  } catch (error) {
    if (import.meta.env.DEV) {
      logger.error('Environment validation failed:', (error as Error).message);
      logger.error('   Check your .env file or Lovable environment settings.');
    }
    throw error;
  }
}

/**
 * Config validada. Resolvida sob demanda: `import` deste modulo nao lanca mais,
 * e o erro aparece no primeiro acesso (onde o consumidor pode tratar).
 */
export const env: EnvConfig = {
  get SUPABASE_URL() {
    return validateEnv().SUPABASE_URL;
  },
  get SUPABASE_ANON_KEY() {
    return validateEnv().SUPABASE_ANON_KEY;
  },
  get SUPABASE_PROJECT_ID() {
    return (
      // `||`, nao `??`: variavel presente porem vazia (build sem a env) tambem
      // cai no projeto oficial.
      (import.meta.env['VITE_SUPABASE_PROJECT_ID'] as string | undefined) ||
      'qdlnzopxrlsoljcrcmzv'
    );
  },
};

/** Check if running in development mode */
export const isDev = import.meta.env.DEV;

/** Check if running in production mode */
export const isProd = import.meta.env.PROD;
