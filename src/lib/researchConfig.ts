/**
 * Configuração persistente do Deep Research.
 * Persiste no banco (por usuário) via tabela `user_research_configs`.
 * Mantém fallback em localStorage para uso offline / sessão anônima e faz
 * migração transparente do valor legado ao autenticar pela primeira vez.
 */
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { logger } from '@/lib/logger';
import type { DbRow } from '@/types/dbRow';
import { carimboDoInquilino } from '@/lib/inquilino';

export type ResearchDepth = 'quick' | 'standard' | 'deep';
export type SearchStrategy = 'broad' | 'balanced' | 'focused';
export type SynthesisModel =
  'claude-sonnet-4-6' | 'claude-opus-4-8' | 'gpt-5-large' | 'gemini-2-5-pro';
export type Language = 'pt' | 'en' | 'es';

export interface ResearchConfig {
  defaultDepth: ResearchDepth;
  maxIterations: number;
  queriesPerIteration: number;
  strategy: SearchStrategy;
  synthesisModel: SynthesisModel;
  language: Language;
  includeInternal: boolean;
  maxTokens: number;
  maxSources: number;
  maxLatencySec: number;
  maxCostUsd: number;
  stopOnNoGaps: boolean;
}

export const DEFAULT_RESEARCH_CONFIG: ResearchConfig = {
  defaultDepth: 'standard',
  maxIterations: 5,
  queriesPerIteration: 3,
  strategy: 'balanced',
  synthesisModel: 'claude-sonnet-4-6',
  language: 'pt',
  includeInternal: true,
  maxTokens: 60_000,
  maxSources: 20,
  maxLatencySec: 180,
  maxCostUsd: 2.0,
  stopOnNoGaps: true,
};

const STORAGE_KEY = 'oracle-research-config-v1';
const CHANGE_EVENT = 'oracle-research-config-changed';

// Etapa 200 do docs/qa/04-PLANO.md: valor salvo fora da faixa (o teto de custo ja
// aceitou USD 50 no passado) tem de ser corrigido na LEITURA, senao o envio continua
// sendo recusado pela edge e o usuario nao tem como descobrir por que.
const LIMITS: { campo: keyof ResearchConfig; min: number; max: number }[] = [
  { campo: 'maxIterations', min: 1, max: 10 },
  { campo: 'queriesPerIteration', min: 1, max: 5 },
  { campo: 'maxTokens', min: 1_000, max: 500_000 },
  { campo: 'maxSources', min: 5, max: 50 },
  { campo: 'maxLatencySec', min: 30, max: 600 },
  { campo: 'maxCostUsd', min: 0.1, max: 20 },
];

function mergeWithDefaults(raw: DbRow): ResearchConfig {
  if (!raw || typeof raw !== 'object') return DEFAULT_RESEARCH_CONFIG;
  const merged = { ...DEFAULT_RESEARCH_CONFIG, ...(raw as Partial<ResearchConfig>) };
  for (const { campo, min, max } of LIMITS) {
    const v = merged[campo];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      (merged as unknown as Record<string, unknown>)[campo] = (
        DEFAULT_RESEARCH_CONFIG as unknown as Record<string, unknown>
      )[campo];
    } else if (v < min || v > max) {
      (merged as unknown as Record<string, unknown>)[campo] = Math.min(Math.max(v, min), max);
    }
  }
  return merged;
}

function loadFromLocalStorage(): ResearchConfig {
  if (typeof window === 'undefined') return DEFAULT_RESEARCH_CONFIG;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? mergeWithDefaults(JSON.parse(raw)) : DEFAULT_RESEARCH_CONFIG;
  } catch {
    return DEFAULT_RESEARCH_CONFIG;
  }
}

function writeLocalStorage(cfg: ResearchConfig): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
}

async function fetchRemoteConfig(userId: string): Promise<ResearchConfig | null> {
  const { data, error } = await supabaseExternal
    .from('user_research_configs')
    .select('config')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) {
    logger.warn('researchConfig.fetchRemote failed', { error: error.message });
    throw error;
  }
  return data?.config ? mergeWithDefaults(data.config) : null;
}

async function upsertRemoteConfig(cfg: ResearchConfig): Promise<void> {
  const { error } = await supabase.from('user_research_configs').upsert(
    [
      {
        ...(await carimboDoInquilino()),
        config: cfg as unknown as import('@/integrations/supabase/types').Json,
      },
    ],
    { onConflict: 'user_id' },
  );
  if (error) {
    logger.warn('researchConfig.upsertRemote failed', { error: error.message });
    throw error;
  }
}

/**
 * Hook reativo: busca a config do banco quando há sessão, cai para localStorage
 * quando anônimo/offline. Ao salvar, grava no banco e no localStorage.
 */
export function useResearchConfig(): [
  ResearchConfig,
  (cfg: ResearchConfig) => Promise<void>,
  { loading: boolean; userId: string | null },
] {
  const [cfg, setCfg] = useState<ResearchConfig>(() => loadFromLocalStorage());
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Reage a mudanças no cache local (ex.: entre múltiplas abas)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handler = () => setCfg(loadFromLocalStorage());
    window.addEventListener(CHANGE_EVENT, handler);
    return () => window.removeEventListener(CHANGE_EVENT, handler);
  }, []);

  // Bootstrap: autentica → busca no banco → migra localStorage legado se necessário
  useEffect(() => {
    let cancelled = false;

    const bootstrap = async (uid: string | null) => {
      setLoading(true);
      if (!uid) {
        if (!cancelled) {
          setCfg(loadFromLocalStorage());
          setUserId(null);
          setLoading(false);
        }
        return;
      }

      let remote: ResearchConfig | null;
      try {
        remote = await fetchRemoteConfig(uid);
      } catch {
        // Falha de leitura não é "sem registro": migrar aqui gravaria por cima do
        // que está salvo no banco. Segue com o cache deste navegador.
        if (!cancelled) {
          setCfg(loadFromLocalStorage());
          setUserId(uid);
          setLoading(false);
        }
        return;
      }
      if (cancelled) return;

      if (remote) {
        setCfg(remote);
        writeLocalStorage(remote);
      } else {
        // Sem registro no banco → migra o localStorage (ou default) para o banco
        const local = loadFromLocalStorage();
        try {
          await upsertRemoteConfig(local);
        } catch {
          /* mantém local */
        }
        if (!cancelled) setCfg(local);
      }

      if (!cancelled) {
        setUserId(uid);
        setLoading(false);
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      void bootstrap(data.session?.user.id ?? null);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_evt, session) => {
      void bootstrap(session?.user.id ?? null);
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  const update = useCallback(
    async (next: ResearchConfig) => {
      setCfg(next);
      writeLocalStorage(next);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
      }
      // O erro sobe: quem salva precisa saber que ficou só neste navegador.
      if (userId) await upsertRemoteConfig(next);
    },
    [userId],
  );

  return [cfg, update, { loading, userId }];
}
