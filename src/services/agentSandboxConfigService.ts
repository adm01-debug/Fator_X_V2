import { supabaseExternal } from '@/integrations/supabase/externalClient';
import type { Database } from '@/integrations/supabase/types';
import {
  DEFAULT_CONFIG,
  RUNTIME_OPTIONS,
  type SandboxConfig,
  type SandboxRuntime,
} from '@/components/workflows/sandbox/sandboxTypes';

type TabelaConfig = Database['public']['Tables']['agent_sandbox_configs'];

const RUNTIMES: SandboxRuntime[] = RUNTIME_OPTIONS.map((r) => r.id);

function numero(valor: unknown, padrao: number, min: number, max: number): number {
  const n = typeof valor === 'number' ? valor : Number(valor);
  if (!Number.isFinite(n)) return padrao;
  return Math.min(max, Math.max(min, n));
}

function booleano(valor: unknown, padrao: boolean): boolean {
  return typeof valor === 'boolean' ? valor : padrao;
}

function textos(valor: unknown, padrao: string[]): string[] {
  if (!Array.isArray(valor)) return padrao;
  const limpos = valor.filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
  return limpos.map((v) => v.trim());
}

/**
 * A config vem de uma coluna jsonb escrita por versoes diferentes da UI: pode faltar campo,
 * ter runtime que nao existe mais ou numero fora de faixa. Sem normalizar, um slider recebe
 * `undefined` e o painel quebra em runtime — por isso cada campo e validado contra DEFAULT_CONFIG.
 */
export function normalizarConfigSandbox(bruto: unknown): SandboxConfig {
  const origem = (bruto ?? {}) as Partial<Record<keyof SandboxConfig, unknown>>;
  const runtime = RUNTIMES.includes(origem.runtime as SandboxRuntime)
    ? (origem.runtime as SandboxRuntime)
    : DEFAULT_CONFIG.runtime;

  return {
    runtime,
    image: typeof origem.image === 'string' ? origem.image : DEFAULT_CONFIG.image,
    cpuLimit: numero(origem.cpuLimit, DEFAULT_CONFIG.cpuLimit, 0.1, 16),
    memoryLimitMb: numero(origem.memoryLimitMb, DEFAULT_CONFIG.memoryLimitMb, 64, 32768),
    timeoutSeconds: numero(origem.timeoutSeconds, DEFAULT_CONFIG.timeoutSeconds, 1, 900),
    networkEnabled: booleano(origem.networkEnabled, DEFAULT_CONFIG.networkEnabled),
    allowedDomains: textos(origem.allowedDomains, DEFAULT_CONFIG.allowedDomains),
    allowedLanguages: textos(origem.allowedLanguages, DEFAULT_CONFIG.allowedLanguages),
    maxFileSizeMb: numero(origem.maxFileSizeMb, DEFAULT_CONFIG.maxFileSizeMb, 0, 1024),
    maxWorkspaceSizeMb: numero(
      origem.maxWorkspaceSizeMb,
      DEFAULT_CONFIG.maxWorkspaceSizeMb,
      0,
      10240,
    ),
    writeAccess: booleano(origem.writeAccess, DEFAULT_CONFIG.writeAccess),
    shellAccess: booleano(origem.shellAccess, DEFAULT_CONFIG.shellAccess),
    envVars:
      origem.envVars && typeof origem.envVars === 'object' && !Array.isArray(origem.envVars)
        ? Object.fromEntries(
            Object.entries(origem.envVars as Record<string, unknown>).filter(
              (par): par is [string, string] => typeof par[1] === 'string',
            ),
          )
        : DEFAULT_CONFIG.envVars,
  };
}

export const agentSandboxConfigService = {
  /**
   * `workspace_id` é NOT NULL e base das policies de RLS, mas não vem do agente
   * no chamador: a linha de `agents` é a fonte. Sem ele o salvamento nunca
   * passava no `NOT NULL` (o tipo antigo de `types.ts` o declarava opcional).
   */
  async resolverWorkspace(agentId: string): Promise<string> {
    const { data, error } = await supabaseExternal
      .from('agents')
      .select('workspace_id')
      .eq('id', agentId)
      .maybeSingle();
    if (error) throw error;
    const workspaceId = (data as { workspace_id?: string | null } | null)?.workspace_id;
    if (!workspaceId)
      throw new Error('Agente sem workspace — config de sandbox não pode ser salva');
    return workspaceId;
  },

  /** Config salva do agente; agente sem linha devolve os padroes (nao e erro). */
  async get(agentId: string): Promise<SandboxConfig> {
    const { data, error } = await supabaseExternal
      .from('agent_sandbox_configs')
      .select('config')
      .eq('agent_id', agentId)
      .maybeSingle();
    if (error) throw error;
    return normalizarConfigSandbox((data as { config?: unknown } | null)?.config);
  },

  async save(agentId: string, config: SandboxConfig): Promise<void> {
    const linha: TabelaConfig['Insert'] = {
      agent_id: agentId,
      workspace_id: await this.resolverWorkspace(agentId),
      config: config as unknown as TabelaConfig['Insert']['config'],
    };
    const { error } = await supabaseExternal
      .from('agent_sandbox_configs')
      .upsert(linha, { onConflict: 'agent_id' });
    if (error) throw error;
  },
};
