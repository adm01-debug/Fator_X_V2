import { create } from 'zustand';
import type { AgentConfig, PromptVersion } from '@/types/agentTypes';
import { DEFAULT_AGENT, TABS } from '@/data/agentBuilderData';
import { supabase } from '@/integrations/supabase/client';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { audit } from '@/lib/auditService';
import { agentToDbRow, dbRowToAgent, generateChangeSummary } from './agentBuilderHelpers';
import { isPublishedStatus, PUBLISH_APPROVAL_MESSAGE, PUBLISH_NOT_APPLIED_MESSAGE, PUBLISH_ERROR_GENERIC } from '@/lib/agentAtivacao';
import { toast } from 'sonner';
import { logger } from '@/lib/logger';
import { getWorkspaceId } from '@/lib/agentService';
import type { DbRow } from '@/types/dbRow';

export interface PlaygroundSeed {
  input: string;
  traceId: string;
}

interface AgentBuilderStore {
  agent: AgentConfig;
  activeTab: string;
  isDirty: boolean;
  isSaving: boolean;
  isLoading: boolean;
  lastSaved?: string;
  /** Mensagem da ultima recusa de publicacao (E131); limpa no proximo save bem-sucedido. */
  saveBlocked?: string;
  savedAgents: AgentConfig[];
  promptVersions: PromptVersion[];
  playgroundSeed: PlaygroundSeed | null;
  playgroundOpenSignal: number;
  /** Etapa 247: incrementa a cada gravacao bem-sucedida (save, autosave ou
   *  exclusao). O store nao conhece o React Query -- quem le este sinal e o
   *  layout, que invalida as chaves na borda. */
  savedSignal: number;

  setPlaygroundSeed: (seed: PlaygroundSeed | null) => void;
  clearPlaygroundSeed: () => void;
  replayTrace: (trace: DbRow) => void;

  setActiveTab: (tab: string) => void;
  nextTab: () => void;
  prevTab: () => void;

  updateAgent: (partial: Partial<AgentConfig>) => void;
  resetAgent: () => void;
  loadAgent: (agent: AgentConfig) => void;

  saveAgent: (summary?: string) => Promise<void>;
  loadAgentFromDB: (id: string) => Promise<void>;
  loadSavedAgents: () => Promise<void>;
  deleteAgent: (id: string) => Promise<void>;
  duplicateAgent: (id: string) => void;

  savePromptVersion: (summary: string) => Promise<void>;
  loadPromptVersions: () => Promise<void>;
  activatePromptVersion: (versionId: string) => Promise<void>;
  rollbackToVersion: (versionId: string) => Promise<void>;

  exportJSON: () => string;
  exportMarkdown: () => string;

  getCompleteness: () => number;
  getActiveMemoryTypes: () => string[];
  getActiveToolsCount: () => number;
  getActiveGuardrailsCount: () => number;
  getEstimatedMonthlyCost: () => number;
}

let autoSaveTimer: number | undefined;

export const useAgentBuilderStore = create<AgentBuilderStore>((set, get) => ({
  agent: { ...DEFAULT_AGENT },
  activeTab: TABS[0].id,
  isDirty: false,
  isSaving: false,
  isLoading: false,
  lastSaved: undefined,
  savedAgents: [],
  promptVersions: [],
  playgroundSeed: null,
  playgroundOpenSignal: 0,
  savedSignal: 0,

  setPlaygroundSeed: (seed) => set({ playgroundSeed: seed }),
  clearPlaygroundSeed: () => set({ playgroundSeed: null }),
  replayTrace: (trace) =>
    set((s) => ({
      playgroundSeed: { input: trace.user_input, traceId: trace.id },
      playgroundOpenSignal: s.playgroundOpenSignal + 1,
    })),

  setActiveTab: (tab) => set({ activeTab: tab }),

  nextTab: () => {
    const { activeTab } = get();
    const idx = TABS.findIndex((t) => t.id === activeTab);
    if (idx < TABS.length - 1) set({ activeTab: TABS[idx + 1].id });
  },

  prevTab: () => {
    const { activeTab } = get();
    const idx = TABS.findIndex((t) => t.id === activeTab);
    if (idx > 0) set({ activeTab: TABS[idx - 1].id });
  },

  updateAgent: (partial) => {
    set((s) => ({ agent: { ...s.agent, ...partial }, isDirty: true }));
    // Etapa 241 do docs/qa/04-PLANO.md (HK-SAVE-01): o timer guardava quando salvar
    // e nao o que salvar. Como `get()` rodava 5s depois, trocar de agente nesse meio
    // gravava o agente NOVO por causa de uma edicao no ANTIGO. Captura a identidade
    // no agendamento e descarta o disparo se o agente aberto ja for outro.
    if (autoSaveTimer) clearTimeout(autoSaveTimer);
    const agendadoPara = get().agent.id;
    autoSaveTimer = window.setTimeout(() => {
      const state = get();
      if (state.agent.id !== agendadoPara) return;
      if (state.isDirty && state.agent.id) {
        state.saveAgent();
      }
    }, 5000);
  },

  resetAgent: () => {
    if (autoSaveTimer) clearTimeout(autoSaveTimer);
    set({ agent: { ...DEFAULT_AGENT }, isDirty: false, activeTab: TABS[0].id });
  },

  loadAgent: (agent) => {
    if (autoSaveTimer) clearTimeout(autoSaveTimer);
    set({ agent, isDirty: false, activeTab: TABS[0].id });
  },

  loadAgentFromDB: async (id: string) => {
    // Etapa 241: sair do builder nao pode deixar um autosave armado contra o agente que acabou de sair.
    if (autoSaveTimer) clearTimeout(autoSaveTimer);
    set({ isLoading: true });
    const { data, error } = await supabaseExternal
      .from('agents')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (!error && data) {
      const agent = dbRowToAgent(data);
      set({ agent, isDirty: false, isLoading: false });
    } else {
      set({ isLoading: false });
    }
  },

  saveAgent: async (customSummary?: string, isDraft?: boolean) => {
    if (isDraft) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        const { saveDraftVersion } = await import('@/services/agentDraftVersionsService');
        saveDraftVersion({
          agent: get().agent,
          label: `Rascunho Automático - ${new Date().toLocaleTimeString('pt-BR')}`,
          note: 'Snapshot gerado via criação mágica ou blueprint.',
        });
      }
    }
    set({ isSaving: true });
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      set({ isSaving: false });
      return;
    }

    const agent = get().agent;

    // Etapa 083 do docs/qa/04-PLANO.md (DATA-02). O botao "Salvar" do builder nao passa
    // por `saveAgent` do service: monta a linha com `agentToDbRow`, que fazia
    // `workspace_id: workspace_id || undefined`. E `dbRowToAgent` nao le `workspace_id`
    // do banco, entao o campo chegava sempre vazio aqui e o agente nascia orfao de
    // workspace. Resolver o inquilino antes de montar a linha, e falhar alto, e o que
    // os outros ~20 chamadores de `getWorkspaceId()` ja fazem.
    let workspaceId: string;
    try {
      workspaceId = await getWorkspaceId();
    } catch {
      set({ isSaving: false });
      toast.error('Não foi possível identificar o workspace', {
        description: 'O agente não foi salvo. Entre em um workspace antes de salvar.',
      });
      return;
    }

    const row = agentToDbRow({ ...agent, workspace_id: workspaceId }, user.id);
    const publicandoPelaTela = isPublishedStatus(row.status);
    let statusRecusado: unknown;
    let autoSummary = '';
    // Dono das linhas filhas: o workspace do AGENTE, que no update pode nao ser
    // o do chamador.
    let workspaceDoAgente = workspaceId;

    let error;
    if (agent.id) {
      // ═══ Optimistic locking & Change Detection ═══
      // Etapa 240 do docs/qa/04-PLANO.md (HK-VER-01): sem `error` aqui, uma falha
      // de leitura virava `current === undefined` e o bloco de conflito abaixo era
      // pulado inteiro, em silencio — o save seguia como se ninguem mais editava.
      // E131: este primeiro select nao pede status; a conferencia da recusa le
      // status/name/mission direto do banco, com campos explicitos (o mock dos
      // testes devolve so o que foi pedido).
      const { data: current, error: readErr } = await supabaseExternal
        .from('agents')
        .select('id, workspace_id, version')
        .eq('id', agent.id as string)
        .maybeSingle();
      if (readErr) {
        set({ isSaving: false });
        throw readErr;
      }

      if (current) {
        workspaceDoAgente = (current.workspace_id as string | null) ?? workspaceId;
        if (current.version !== agent.version) {
          set({ isSaving: false });
          const overwrite = window.confirm(
            `⚠️ Conflito de versão detectado!\n\nVocê está na versão ${agent.version}, mas o banco tem a versão ${current.version}.\nAlguém pode ter salvo mudanças depois de você.\n\nDeseja sobrescrever mesmo assim?`,
          );
          if (!overwrite) return;
        }

        // Gera sumário automático se não houver customizado
        if (!customSummary) {
          const oldAgent = dbRowToAgent(current);
          autoSummary = generateChangeSummary(oldAgent, agent);
        }
      }

      // Bump version on update
      // Etapa 240: a versao parte da linha do BANCO, nao da memoria. Incrementar
      // `agent.version` (local, possivelmente velho) fazia o numero andar para tras
      // quando o usuario confirmava sobrescrever — e o controle de concorrencia
      // passava a mentir para todos os saves seguintes, inclusive o snapshot.
      row.version = ((current?.version ?? agent.version) || 1) + 1;
      // NAO reescrever o inquilino num UPDATE: `workspaceId` e o workspace do
      // chamador, e o agente pode pertencer a outro. Mandar esta coluna aqui
      // MOVERIA o agente de workspace — pior que o defeito que esta correcao
      // fecha. O gate acima vale para a criacao, onde a coluna e preenchida.
      delete (row as Record<string, unknown>).workspace_id;

      const { error: erroUpdate } = await supabaseExternal
        .from('agents')
        .update(row)
        .eq('id', agent.id as string);
      let e = erroUpdate;

      // E131: o gatilho do banco recusa a publicacao sem aprovacao com zero linhas
      // alteradas, e o PostgREST responde sem erro. Sem esta conferencia a tela diria
      // "Salvo" e o agente continuaria no rascunho. Le o status gravado e trata como recusa.
      if (!e && publicandoPelaTela) {
        const { data: gravado, error: erroLeitura } = await supabaseExternal
          .from('agents')
          .select('status')
          .eq('id', agent.id as string)
          .maybeSingle();
        if (erroLeitura) {
          e = erroLeitura;
        } else if (!gravado || !isPublishedStatus(gravado.status as string | null)) {
          // So e recusa se o outro campo do mesmo UPDATE (ex.: nome) foi gravado; se nada
          // gravou, o motivo e outro (rede, RLS) e o erro original segue como estava.
          let somenteStatusRecusado = false;
          if (gravado) {
            const { data: conferencia, error: erroConferencia } = await supabaseExternal
              .from('agents')
              .select('name, mission')
              .eq('id', agent.id as string)
              .maybeSingle();
            somenteStatusRecusado =
              !erroConferencia && !!conferencia &&
              (conferencia.name as string) === (row.name as string) &&
              ((conferencia.mission as string | null) ?? null) === ((row.mission as string | null) ?? null);
          }
          if (somenteStatusRecusado) {
            statusRecusado = gravado?.status ?? agent.status;
            e = { message: PUBLISH_APPROVAL_MESSAGE } as unknown as typeof erroUpdate;
          } else {
            e = { message: PUBLISH_ERROR_GENERIC } as unknown as typeof erroUpdate;
          }
        }
      }

      // FIX P1-01: Audit update
      if (!e) {
        supabaseExternal
          .from('audit_events')
          .insert({
            // O workspace do AGENTE, nao o do chamador: `row.workspace_id` foi
            // removido acima de proposito para o UPDATE nao mover o agente.
            workspace_id: (current?.workspace_id as string | null) ?? workspaceId,
            user_id: user.id,
            event_type: 'agent_updated',
            resource_type: 'agent',
            resource_id: agent.id,
            action: 'update',
            metadata: { version: row.version, summary: customSummary || autoSummary },
          })
          .then(() => {});
      }
      if (!e) {
        set((s) => ({ agent: { ...s.agent, version: row.version } }));
      }
      error = e;
    } else {
      const { data, error: e } = await supabaseExternal
        .from('agents')
        .insert(row)
        .select('id, workspace_id')
        .single();
      error = publicandoPelaTela && e ? ({ message: PUBLISH_APPROVAL_MESSAGE } as unknown as typeof e) : e;
      autoSummary = 'Criação inicial do agente';
      if (!e && data) {
        set((s) => ({ agent: { ...s.agent, id: data.id, workspace_id: data.workspace_id } }));

        // FIX P1-01: Audit creation
        supabaseExternal
          .from('audit_events')
          .insert({
            workspace_id: data.workspace_id,
            user_id: user.id,
            event_type: 'agent_created',
            resource_type: 'agent',
            resource_id: data.id,
            action: 'create',
            metadata: { name: agent.name },
          })
          .then(() => {});
      }
    }

    const mensagemErro = error ? String((error as { message?: string }).message ?? '') : '';
    const recusaDePublicacao = Boolean(error) && (statusRecusado !== undefined || mensagemErro === PUBLISH_APPROVAL_MESSAGE);
    if (recusaDePublicacao) {
      toast.error(PUBLISH_APPROVAL_MESSAGE);
      if (typeof statusRecusado === 'string') {
        set((st) => ({ agent: { ...st.agent, status: statusRecusado as AgentConfig['status'] } }));
      }
    } else if (publicandoPelaTela && error) {
      toast.error(`${PUBLISH_ERROR_GENERIC} ${mensagemErro}`.trim());
      // O status nao ficou publicado: recarrega do banco o que de fato ficou gravado.
      const { data: atual } = await supabaseExternal
        .from('agents')
        .select('status')
        .eq('id', agent.id as string)
        .maybeSingle();
      const statusBanco = atual?.status as AgentConfig['status'] | null | undefined;
      if (statusBanco) {
        set((s) => ({ agent: { ...s.agent, status: statusBanco } }));
      }
    }
    const now = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    set({
      isSaving: false,
      // E131: se o banco recusou a publicacao, a tela continua com alteracao pendente;
      // nos demais casos o estado de sujeira segue o resultado do salvamento.
      isDirty: recusaDePublicacao ? true : !error,
      lastSaved: error ? undefined : now,
      saveBlocked: recusaDePublicacao ? PUBLISH_NOT_APPLIED_MESSAGE : undefined,
      // Avisa o layout (que tem o React Query) que as chaves ficaram velhas.
      ...(error ? {} : { savedSignal: get().savedSignal + 1 }),
    });
    console.log('DBG pos-set', get().isDirty, get().isSaving, !!error, recusaDePublicacao);

    if (!error) {
      const savedAgent = get().agent;
      const agentId = (agent.id || savedAgent.id) as string;
      if (agent.id) {
        audit.agentUpdated(agent.id as string, ['config']);
      } else if (savedAgent.id) {
        audit.agentCreated(savedAgent.id as string, savedAgent.name);
      }
      // ═══ Política de ferramentas (tool_policies) ═══
      // A chave lógica é (agent_id, config->>'name') — índice único
      // ux_tool_policies_agent_nome (etapa 142). tool_integrations está vazia em
      // produção, então o id da integração não pode ser resolvido pelo nome; a
      // normalização para (agent_id, tool_integration_id) fica registrada como
      // pendente no progresso. O índice é parcial e por expressão, fora do
      // alcance do `onConflict` do PostgREST: a gravação procura a linha e decide
      // entre update e insert; na corrida entre dois clientes, o índice recusa o
      // segundo insert e o erro entra em `falhas`.
      if (agentId && savedAgent.tools?.length > 0) {
        const falhas: string[] = [];
        for (const tool of savedAgent.tools) {
          const payload = {
            agent_id: agentId,
            is_allowed: tool.enabled,
            max_calls_per_run: tool.max_calls_per_session,
            requires_approval: tool.requires_approval,
            config: {
              name: tool.name,
              category: tool.category,
              permission_level: tool.permission_level,
            },
          };
          const { data: existentes, error: erroBusca } = await supabaseExternal
            .from('tool_policies')
            .select('id')
            .eq('agent_id', agentId)
            .eq('config->>name', tool.name)
            .order('id', { ascending: true })
            .limit(1);
          if (erroBusca) {
            falhas.push(`${tool.name}: ${erroBusca.message}`);
            continue;
          }
          const existenteId = existentes?.[0]?.id as string | undefined;
          // `workspace_id` e `user_id` so no insert: a RLS de insert exige os dois
          // (nao ha default no banco) e o update nao deve trocar o dono da linha.
          const { error: erroGrava } = existenteId
            ? await supabaseExternal.from('tool_policies').update(payload).eq('id', existenteId)
            : await supabaseExternal
                .from('tool_policies')
                .insert({ ...payload, workspace_id: workspaceDoAgente, user_id: user.id });
          if (erroGrava) falhas.push(`${tool.name}: ${erroGrava.message}`);
        }
        if (falhas.length > 0) {
          logger.error('[agentBuilder] políticas de ferramenta não gravadas', {
            agentId,
            falhas,
          });
          toast.warning(
            `Agente salvo, mas ${falhas.length} política(s) de ferramenta não foi(ram) gravada(s).`,
          );
        }
      }
      // ═══ Auto-versioning: snapshot agent config on every save ═══
      if (agentId) {
        supabaseExternal
          .from('agent_versions')
          .insert({
            agent_id: agentId,
            version: savedAgent.version || 1,
            config: row.config || {},
            system_prompt: ((row.config as Record<string, unknown>)?.system_prompt as string) || '',
            model: savedAgent.model,
            created_by: user.id,
            change_summary: customSummary || autoSummary || `Save at ${now}`,
            environment:
              savedAgent.status === 'production'
                ? 'production'
                : savedAgent.status === 'staging'
                  ? 'staging'
                  : 'development',
          } as never)
          .then(
            () => {},
            (e: { message?: string } | null) => {
              // Nao bloqueia o save: a versao e um snapshot, nao a gravacao.
              // Mas some em silencio e ninguem fica sabendo que o historico tem
              // buraco -- a etapa 247 pediu o log justamente para provar que a
              // duplicacao que o comentario antigo dava como esperada sumiu
              // (a etapa 240 corrigiu o numero da versao).
              logger.error('Falha ao gravar agent_versions', {
                agentId,
                error: e?.message ?? String(e),
              });
            },
          );
      }
    }
  },

  loadSavedAgents: async () => {
    const { data } = await supabaseExternal
      .from('agents')
      .select('*')
      .order('updated_at', { ascending: false });
    if (data) {
      set({ savedAgents: data.map(dbRowToAgent) });
    }
  },

  deleteAgent: async (id: string) => {
    // Etapa 193 do docs/qa/04-PLANO.md: o await nao lia `error`. Quando a policy
    // de UPDATE (user_id = auth.uid()) recusava ou a rede caia, o agente saia da
    // lista mesmo assim e a auditoria registrava uma exclusao que nao houve.
    // Ordem correta: grava -> confere -> so entao mexe na memoria e na trilha.
    const agent = get().savedAgents.find((a) => a.id === id);
    // Soft delete — preserva dados para auditoria
    const { error } = await supabaseExternal
      .from('agents')
      .update({ status: 'archived' as const })
      .eq('id', id);
    if (error) throw error;
    set((s) => ({
      savedAgents: s.savedAgents.filter((a) => a.id !== id),
      // Sem isto, a lista de agentes de outra tela mantem o agente excluido.
      savedSignal: s.savedSignal + 1,
    }));
    audit.agentDeleted(id, agent?.name ?? 'unknown');
  },

  duplicateAgent: () => {
    const { agent } = get();
    set({
      agent: {
        ...agent,
        id: undefined,
        name: `${agent.name} (cópia)`,
        status: 'draft',
        version: 1,
      },
      isDirty: true,
    });
  },

  savePromptVersion: async (summary: string) => {
    const { agent, promptVersions } = get();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user || !agent.id) return;

    const newVersion =
      (promptVersions.length > 0 ? Math.max(...promptVersions.map((v) => v.version)) : 0) + 1;

    // Deactivate old versions
    if (promptVersions.length > 0) {
      await supabaseExternal
        .from('prompt_versions')
        .update({ is_active: false })
        .eq('agent_id', agent.id);
    }

    const { data, error } = await supabaseExternal
      .from('prompt_versions')
      .insert({
        agent_id: agent.id,
        user_id: user.id,
        version: newVersion,
        content: agent.system_prompt,
        change_summary: summary,
        is_active: true,
      })
      .select()
      .single();

    if (!error && data) {
      const pv: PromptVersion = {
        id: data.id,
        version: data.version ?? 1,
        content: data.content ?? '',
        change_summary: data.change_summary || '',
        author: 'user',
        is_active: true,
        created_at: data.created_at ?? new Date().toISOString(),
      };
      set({
        promptVersions: [...promptVersions.map((v) => ({ ...v, is_active: false })), pv],
        agent: { ...agent, system_prompt_version: newVersion },
      });
    }
  },

  loadPromptVersions: async () => {
    const agent = get().agent;
    if (!agent.id) return;
    const { data } = await supabaseExternal
      .from('prompt_versions')
      .select('*')
      .eq('agent_id', agent.id)
      .order('version', { ascending: false });
    if (data) {
      set({
        promptVersions: data.map((d) => ({
          id: d.id,
          version: d.version ?? 1,
          content: d.content ?? '',
          change_summary: d.change_summary || '',
          author: 'user',
          is_active: d.is_active ?? false,
          created_at: d.created_at ?? new Date().toISOString(),
        })),
      });
    }
  },

  activatePromptVersion: async (versionId: string) => {
    const { promptVersions, agent } = get();
    const target = promptVersions.find((v) => v.id === versionId);
    if (!target || !agent.id) return;

    await supabaseExternal
      .from('prompt_versions')
      .update({ is_active: false })
      .eq('agent_id', agent.id);
    await supabaseExternal.from('prompt_versions').update({ is_active: true }).eq('id', versionId);

    set({
      promptVersions: promptVersions.map((v) => ({ ...v, is_active: v.id === versionId })),
      agent: { ...agent, system_prompt: target.content, system_prompt_version: target.version },
      isDirty: true,
    });
  },

  rollbackToVersion: async (versionId: string) => {
    const { promptVersions, agent } = get();
    const target = promptVersions.find((v) => v.id === versionId);
    if (!target || !agent.id) return;

    // A rollback in prompt versioning creates a NEW version with the old content
    // to maintain a clean linear audit trail.
    const newVersion =
      (promptVersions.length > 0 ? Math.max(...promptVersions.map((v) => v.version)) : 0) + 1;
    const summary = `Rollback para v${target.version} (${target.change_summary.slice(0, 30)}...)`;

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;

    // Deactivate current
    await supabaseExternal
      .from('prompt_versions')
      .update({ is_active: false })
      .eq('agent_id', agent.id);

    // Create new version with target content
    const { data, error } = await supabaseExternal
      .from('prompt_versions')
      .insert({
        agent_id: agent.id,
        user_id: user.id,
        version: newVersion,
        content: target.content,
        change_summary: summary,
        is_active: true,
      })
      .select()
      .single();

    if (!error && data) {
      const pv: PromptVersion = {
        id: data.id,
        version: data.version ?? 1,
        content: data.content ?? '',
        change_summary: data.change_summary || '',
        author: 'user',
        is_active: true,
        created_at: data.created_at ?? new Date().toISOString(),
      };
      set({
        promptVersions: [...promptVersions.map((v) => ({ ...v, is_active: false })), pv],
        agent: { ...agent, system_prompt: target.content, system_prompt_version: newVersion },
        isDirty: false,
      });
      audit.agentUpdated(agent.id, ['prompt_rollback']);
    }
  },

  exportJSON: () => JSON.stringify(get().agent, null, 2),

  exportMarkdown: () => {
    const a = get().agent;
    const memoryTypes = [
      a.memory_short_term && 'Curto Prazo',
      a.memory_episodic && 'Episódica',
      a.memory_semantic && 'Semântica',
      a.memory_procedural && 'Procedural',
      a.memory_profile && 'Perfil',
      a.memory_shared && 'Organizacional',
    ].filter(Boolean);
    const activeTools = a.tools.filter((t) => t.enabled);
    const activeGuardrails = a.guardrails.filter((g) => g.enabled);

    return [
      `# ${a.avatar_emoji} ${a.name}`,
      '',
      `**Missão:** ${a.mission}`,
      `**Persona:** ${a.persona}`,
      `**Modelo:** ${a.model}`,
      `**Raciocínio:** ${a.reasoning}`,
      `**Status:** ${a.status}`,
      `**Versão:** ${a.version}`,
      '',
      '## Memória',
      memoryTypes.length > 0 ? memoryTypes.map((t) => `- ${t}`).join('\n') : '- Nenhuma ativa',
      '',
      '## RAG',
      `- Arquitetura: ${a.rag_architecture}`,
      `- Vector DB: ${a.rag_vector_db}`,
      `- Fontes: ${a.rag_sources.length}`,
      '',
      '## Ferramentas',
      activeTools.length > 0 ? activeTools.map((t) => `- ${t.name}`).join('\n') : '- Nenhuma ativa',
      '',
      '## Guardrails',
      activeGuardrails.length > 0
        ? activeGuardrails.map((g) => `- ${g.name} (${g.severity})`).join('\n')
        : '- Nenhum ativo',
      '',
      '## System Prompt',
      '```',
      a.system_prompt || '(vazio)',
      '```',
      '',
      '## Deploy',
      `- Ambiente: ${a.deploy_environment}`,
      `- Canais: ${a.deploy_channels.filter((c) => c.enabled).length}`,
      '',
    ].join('\n');
  },

  getEstimatedMonthlyCost: () => {
    const a = get().agent;
    const modelCosts: Record<string, number> = {
      'claude-opus-4.6': 150,
      'claude-sonnet-4.6': 50,
      'claude-haiku-4.5': 15,
      'gpt-4o': 60,
      'gemini-2.5-pro': 40,
      'llama-4': 20,
      custom: 50,
    };
    const base = modelCosts[a.model] || 50;
    const toolMultiplier = 1 + a.tools.filter((t) => t.enabled).length * 0.05;
    const ragMultiplier = a.rag_sources.length > 0 ? 1.2 : 1;
    return Math.round(base * toolMultiplier * ragMultiplier);
  },

  getCompleteness: () => {
    const a = get().agent;
    let score = 0;
    if (a.name) score += 10;
    if (a.mission) score += 10;
    if (a.model) score += 10;
    if (a.system_prompt.length > 50) score += 15;
    if (a.tools.length > 0) score += 10;
    if (a.guardrails.length > 0) score += 10;
    if (a.test_cases.length > 0) score += 10;
    if (a.rag_sources.length > 0) score += 10;
    if (a.memory_episodic || a.memory_semantic) score += 10;
    if (a.logging_enabled) score += 5;
    return Math.min(score, 100);
  },

  getActiveMemoryTypes: () => {
    const a = get().agent;
    const types: string[] = [];
    if (a.memory_short_term) types.push('short_term');
    if (a.memory_episodic) types.push('episodic');
    if (a.memory_semantic) types.push('semantic');
    if (a.memory_procedural) types.push('procedural');
    if (a.memory_profile) types.push('profile');
    if (a.memory_shared) types.push('shared');
    return types;
  },

  getActiveToolsCount: () => get().agent.tools.filter((t) => t.enabled).length,

  getActiveGuardrailsCount: () => get().agent.guardrails.filter((g) => g.enabled).length,
}));
