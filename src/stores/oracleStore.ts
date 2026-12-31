import { create } from 'zustand';
import { saveOracleHistory } from '@/lib/oracleHistory';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { logger } from '@/lib/logger';

export type {
  OracleMode,
  OraclePreset,
  ModelResponse,
  ConsensusPoint,
  Citation,
  OracleResult,
} from './types/oracleTypes';
import type { ConsensusPoint, ModelResponse, OracleMode, OracleResult } from './types/oracleTypes';

/** Eventos SSE emitidos pela edge `oracle-council`. */
type EventoOracle =
  | { type: 'stage'; data: { stage: number; label: string } }
  | { type: 'member_response'; data: ModelResponse }
  | { type: 'review_complete'; data: { consensus_points?: ConsensusPoint[] } }
  | { type: 'final'; data: Partial<OracleResult> }
  | { type: 'error'; data: string };

/**
 * Etapa 243: teto de re-tentativas automaticas. O plano pede uma tentativa extra
 * (o comentario original dizia "once"); o teto fica nomeado para quem quiser mudar.
 */
const MAX_TENTATIVAS_AUTOMATICAS = 1;
export { ORACLE_MODES, ORACLE_PRESETS } from './presets/oraclePresets';
import { ORACLE_MODES, ORACLE_PRESETS } from './presets/oraclePresets';

interface OracleStore {
  query: string;
  mode: OracleMode;
  selectedPreset: string;
  isRunning: boolean;
  isReplaying: boolean;
  currentStage: number;
  stageLabel: string;
  results: OracleResult | null;
  error: string | null;
  history: Array<{
    query: string;
    results: OracleResult;
    timestamp: string;
    preset: string;
    mode: OracleMode;
  }>;
  enableThinking: boolean;
  chairmanModel: string;
  chairmanSelection: 'auto' | 'manual';
  abortController: AbortController | null;
  customGuardrails: string;

  setQuery: (q: string) => void;
  setMode: (m: OracleMode) => void;
  setSelectedPreset: (p: string) => void;
  setEnableThinking: (v: boolean) => void;
  setChairmanModel: (m: string) => void;
  setChairmanSelection: (s: 'auto' | 'manual') => void;
  setCustomGuardrails: (g: string) => void;
  /**
   * `attempt` conta as re-tentativas automaticas ja feitas nesta cadeia. Nasce
   * com 0 a cada acao do usuario e morre com a cadeia (etapa 243).
   */
  submitQuery: (attempt?: number) => Promise<void>;
  cancelQuery: () => void;
  clearResults: () => void;
  replayEntry: (entry: OracleResult) => Promise<void>;
}

// ═══ STORE ═══

export const useOracleStore = create<OracleStore>((set, get) => ({
  query: '',
  mode: 'council',
  selectedPreset: 'executive',
  isRunning: false,
  isReplaying: false,
  currentStage: 0,
  stageLabel: '',
  results: null,
  error: null,
  history: [],
  enableThinking: false,
  chairmanModel: 'openai/gpt-4o',
  chairmanSelection: 'auto',
  abortController: null,
  customGuardrails: '',

  setQuery: (query) => set({ query }),
  setMode: (mode) => set({ mode }),
  setSelectedPreset: (selectedPreset) => {
    const preset = ORACLE_PRESETS.find((p) => p.id === selectedPreset);
    if (preset) {
      set({
        selectedPreset,
        mode: preset.mode,
        enableThinking: preset.enableThinking,
        chairmanModel: preset.chairman,
      });
    }
  },
  setEnableThinking: (enableThinking) => set({ enableThinking }),
  setChairmanModel: (chairmanModel) => set({ chairmanModel }),
  setChairmanSelection: (chairmanSelection) => set({ chairmanSelection }),
  setCustomGuardrails: (customGuardrails) => set({ customGuardrails }),

  cancelQuery: () => {
    const { abortController } = get();
    if (abortController) {
      abortController.abort();
      set({ isRunning: false, stageLabel: 'Cancelado pelo usuário', abortController: null });
    }
  },

  replayEntry: async (entry: OracleResult) => {
    set({
      isRunning: true,
      isReplaying: true,
      currentStage: 1,
      stageLabel: 'Iniciando Replay...',
      results: null,
      error: null,
    });

    // Simulate Stage 1
    await new Promise((r) => setTimeout(r, 1000));
    set({ currentStage: 1, stageLabel: 'Replay: Coletando opiniões...' });

    const results: Record<string, unknown> & { stage1_results: unknown[]; metrics: unknown } = {
      stage1_results: [],
      metrics: entry.metrics,
    };
    for (const res of entry.stage1_results) {
      await new Promise((r) => setTimeout(r, 800));
      (results.stage1_results as unknown[]).push(res);
      set({ results: { ...results } as unknown as OracleResult });
    }

    // Simulate Stage 2
    if (entry.stage2_results?.length) {
      await new Promise((r) => setTimeout(r, 1000));
      set({ currentStage: 2, stageLabel: 'Replay: Realizando Peer-Review...' });
      await new Promise((r) => setTimeout(r, 1000));
      results.stage2_results = entry.stage2_results;
      set({ results: { ...results } as unknown as OracleResult });
    }

    // Simulate Stage 3
    await new Promise((r) => setTimeout(r, 1000));
    set({ currentStage: 3, stageLabel: 'Replay: Síntese do Presidente...' });
    await new Promise((r) => setTimeout(r, 1500));

    set({
      results: entry,
      currentStage: 3,
      stageLabel: 'Replay concluído',
      isRunning: false,
      isReplaying: false,
    });
  },

  submitQuery: async (attempt = 0) => {
    const { query, selectedPreset, mode, enableThinking, chairmanModel, customGuardrails } = get();
    if (!query.trim()) return;

    const controller = new AbortController();
    const preset = ORACLE_PRESETS.find((p) => p.id === selectedPreset) || ORACLE_PRESETS[0];
    const modeConfig = ORACLE_MODES[mode];

    set({
      isRunning: true,
      isReplaying: false,
      currentStage: 1,
      stageLabel: modeConfig.stages[0],
      results: null,
      error: null,
      abortController: controller,
    });

    try {
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
      const supabaseAnonKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
      const {
        data: { session },
      } = await supabase.auth.getSession();

      const response = await fetch(`${supabaseUrl}/functions/v1/oracle-council`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token}`,
          apikey: supabaseAnonKey,
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({
          query,
          mode,
          members: preset.members,
          chairman_model: chairmanModel,
          enable_peer_review: preset.enablePeerReview,
          enable_thinking: enableThinking,
          preset_id: preset.id,
          custom_guardrails: customGuardrails,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || 'Falha na conexão com o conselho');
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      const tempResults: Record<string, unknown> & { stage1_results: unknown[] } = {
        stage1_results: [],
        metrics: { total_latency_ms: 0, total_cost_usd: 0, total_tokens: 0, models_used: 0 },
      };

      // Etapa 244 do docs/qa/04-PLANO.md (ORA-SSE-01): o mesmo leitor de SSE existe
      // em `useStreamingResponse.ts:165-167` e so la aprendia que o fluxo nao respeita
      // fronteira de linha. Sem `{ stream: true }` um caractere multibyte partido
      // entre pacotes saia corrompido; sem buffer entre iteracoes uma linha
      // `data: {...}` partida era processada pela metade e o `JSON.parse` lancava,
      // derrubando a resposta ja construida e refazendo a consulta inteira (custo de
      // LLM) -- e quanto mais longa a resposta, mais frequente.
      let buffer = '';

      const processarLinha = (raw: string) => {
        if (!raw.startsWith('data: ')) return;
        let evento: EventoOracle;
        try {
          evento = JSON.parse(raw.slice(6));
        } catch {
          // Linha ilegivel nao tem como virar conteudo: ignora e segue o fluxo.
          logger.warn('[oracle] evento SSE ilegivel, ignorado', { linha: raw.slice(0, 200) });
          return;
        }

        if (evento.type === 'stage') {
          set({ currentStage: evento.data.stage, stageLabel: evento.data.label });
        } else if (evento.type === 'member_response') {
          tempResults.stage1_results.push(evento.data);
          set({ results: { ...tempResults } as unknown as OracleResult });
        } else if (evento.type === 'review_complete') {
          tempResults.stage2_results = [evento.data];
          tempResults.consensus_points = evento.data.consensus_points || [];
          set({ results: { ...tempResults } as unknown as OracleResult });
        } else if (evento.type === 'final') {
          const finalResults = { ...tempResults, ...evento.data } as unknown as OracleResult;
          set({
            results: finalResults,
            currentStage: modeConfig.stages.length,
            stageLabel: modeConfig.stages[modeConfig.stages.length - 1],
            isRunning: false,
            abortController: null,
            history: [
              ...get().history,
              {
                query,
                results: finalResults,
                timestamp: new Date().toISOString(),
                preset: preset.id,
                mode,
              },
            ],
          });

          saveOracleHistory(
            query,
            mode,
            preset.id,
            preset.name,
            chairmanModel,
            enableThinking,
            finalResults,
          ).catch((err) => {
            logger.error('Erro ao salvar histórico do Oráculo:', err);
            toast.error(
              'Não foi possível salvar no histórico, mas o resultado está disponível abaixo.',
            );
          });
        } else if (evento.type === 'error') {
          throw new Error(evento.data);
        }
      };

      while (true) {
        const { done, value } = await reader!.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) processarLinha(line.trim());
      }

      // `done` pode chegar com o ultimo evento ainda no buffer — e o evento
      // `final` e justamente o ultimo.
      if (buffer.trim()) processarLinha(buffer.trim());
    } catch (e: unknown) {
      if (e instanceof Error && e.name === 'AbortError') return;
      const msg = e instanceof Error ? e.message : 'Erro ao consultar o Oráculo';
      set({
        error: msg,
        isRunning: false,
        currentStage: 0,
        stageLabel: '',
        abortController: null,
      });

      // Etapa 243 do docs/qa/04-PLANO.md (ORA-RETRY-01): o comentario dizia "once"
      // e o codigo nao fazia isso — cada falha reagendava a si mesma, 20 req/min
      // para sempre enquanto o servico estivesse fora, gastando token a cada volta.
      // O teto vem por parametro: morre com a cadeia de chamadas e nao precisa de
      // reset no store.
      const transitório =
        msg.includes('fetch') ||
        msg.includes('network') ||
        msg.includes('502') ||
        msg.includes('503');

      if (transitório && attempt < MAX_TENTATIVAS_AUTOMATICAS) {
        const espera = 2000 * 2 ** attempt;
        toast.info(
          `Erro de conexão ou timeout. Tentando novamente em ${Math.round(espera / 1000)} segundos...`,
        );
        setTimeout(() => {
          // O usuario pode ter cancelado, iniciado outra consulta ou desmontado a
          // tela nesses segundos: nao re-tenta por cima de nenhum dos tres.
          const agora = get();
          if (agora.isRunning || agora.abortController) return;
          void get().submitQuery(attempt + 1);
        }, espera);
      } else if (transitório) {
        // Teto atingido: a mensagem nao pode continuar prometendo nova tentativa.
        toast.error('Não foi possível concluir: o serviço do Oráculo está indisponível.', {
          description: 'Tente novamente em alguns instantes.',
        });
      }
    }
  },

  clearResults: () => set({ results: null, currentStage: 0, stageLabel: '', error: null }),
}));
