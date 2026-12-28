import { create } from 'zustand';
import type { AgentConfig, PromptVersion } from '@/types/agentTypes';
import { DEFAULT_AGENT, TABS } from '@/data/agentBuilderData';
import { supabase } from '@/integrations/supabase/client';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { audit } from '@/lib/auditService';
import { agentToDbRow, dbRowToAgent, generateChangeSummary } from './agentBuilderHelpers';
import { toast } from 'sonner';
import { logger } from '@/lib/logger';
import { getWorkspaceId } from '@/lib/agentService';
import { carimboDoPai } from '@/lib/carimboDoPai';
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
  /** Carga que não trouxe o agente pedido. Enquanto existir, não há agente aberto para editar. */
  loadError: { id: string; naoEncontrado: boolean; mensagem?: string } | null;
  lastSaved?: string;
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
/** Só a última carga pedida pode preencher a tela: a resposta de uma anterior chega atrasada. */
let cargaAtual = 0;

const proximaVersao = (versoes: PromptVersion[]) =>
  Math.max(0, ...versoes.map((v) => v.version)) + 1;

async function desativarOutras(agentId: string, versaoAtiva: string) {
  const { error } = await supabaseExternal
    .from('prompt_versions')
    .update({ is_active: false })
    .eq('agent_id', agentId)
    .neq('id', versaoAtiva);
  if (error) throw error;
}

/**
 * Grava a versão nova já ativa e só depois desativa as outras: se a gravação falhar, a versão
 * que estava ativa continua ativa.
 */
async function criarVersaoAtiva(
  agentId: string,
  versao: { version: number; content: string; change_summary: string },
): Promise<PromptVersion> {
  const { data, error } = await supabaseExternal
    .from('prompt_versions')
    .insert({
      ...(await carimboDoPai('agents', agentId)),
      agent_id: agentId,
      ...versao,
      is_active: true,
    })
    .select()
    .single();
  if (error) throw error;
  await desativarOutras(agentId, data.id);
  return {
    ...versao,
    id: data.id,
    author: 'user',
    is_active: true,
    created_at: data.created_at ?? new Date().toISOString(),
  };
}

export const useAgentBuilderStore = create<AgentBuilderStore>((set, get) => ({
  agent: { ...DEFAULT_AGENT },
  activeTab: TABS[0].id,
  isDirty: false,
  isSaving: false,
  isLoading: false,
  loadError: null,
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
    const disparar = () => {
      const state = get();
      if (state.agent.id !== agendadoPara) return;
      // Gravar por cima de um save em andamento disputaria a versao com ele mesmo
      // e acusaria conflito que nao houve: espera a vez.
      if (state.isSaving) {
        autoSaveTimer = window.setTimeout(disparar, 5000);
        return;
      }
      if (state.isDirty && state.agent.id) {
        state.saveAgent();
      }
    };
    autoSaveTimer = window.setTimeout(disparar, 5000);
  },

  resetAgent: () => {
    if (autoSaveTimer) clearTimeout(autoSaveTimer);
    cargaAtual++;
    set({
      agent: { ...DEFAULT_AGENT },
      isDirty: false,
      isLoading: false,
      loadError: null,
      activeTab: TABS[0].id,
    });
  },

  loadAgent: (agent) => {
    if (autoSaveTimer) clearTimeout(autoSaveTimer);
    set({ agent, isDirty: false, loadError: null, activeTab: TABS[0].id });
  },

  loadAgentFromDB: async (id: string) => {
    // Etapa 241: sair do builder nao pode deixar um autosave armado contra o agente que acabou de sair.
    if (autoSaveTimer) clearTimeout(autoSaveTimer);
    const carga = ++cargaAtual;
    set({ isLoading: true, loadError: null });
    const { data, error } = await supabaseExternal
      .from('agents')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (carga !== cargaAtual) return;

    if (!error && data) {
      const agent = dbRowToAgent(data);
      set({ agent, isDirty: false, isLoading: false });
    } else {
      // O agente anterior sai da memória: `saveAgent` grava pelo id que está aqui, não pelo da URL.
      set({
        agent: { ...DEFAULT_AGENT },
        isDirty: false,
        isLoading: false,
        loadError: { id, naoEncontrado: !error, mensagem: error?.message },
      });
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
    let autoSummary = '';
    // Dono das linhas filhas: o workspace do AGENTE, que no update pode nao ser
    // o do chamador.
    let workspaceDoAgente = workspaceId;
    // O usuário pode editar enquanto a gravação está no ar: o que ele mexeu depois do
    // envio não foi salvo e continua pendente.
    let editadoDurante = false;

    let error;
    if (agent.id) {
      // ═══ Optimistic locking & Change Detection ═══
      // Etapa 240 do docs/qa/04-PLANO.md (HK-VER-01): sem `error` aqui, uma falha
      // de leitura virava `current === undefined` e o bloco de conflito abaixo era
      // pulado inteiro, em silencio — o save seguia como se ninguem mais editava.
      const { data: current, error: readErr } = await supabaseExternal
        .from('agents')
        .select('*')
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

      // Compare-and-set: a leitura acima e a escrita abaixo nao sao atomicas. Sem a
      // versao lida no filtro, dois saves simultaneos gravavam a mesma versao e o
      // ultimo apagava o primeiro em silencio.
      let update = supabaseExternal
        .from('agents')
        .update(row)
        .eq('id', agent.id as string);
      if (current) {
        update =
          current.version == null
            ? update.is('version', null)
            : update.eq('version', current.version);
      }
      const { data: gravadas, error: e } = await update.select('id');

      // Zero linhas sem erro: a versao mudou no meio do caminho, ou a RLS recusou.
      // Nos dois casos nada foi gravado e nao pode aparecer como salvo.
      if (!e && !gravadas?.length) {
        set({ isSaving: false });
        toast.error('O agente não foi salvo', {
          description:
            'Outra gravação aconteceu ao mesmo tempo, ou você não tem permissão para editar este agente. Recarregue antes de salvar de novo.',
        });
        return;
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
      error = e;
      editadoDurante = get().agent !== agent;
      if (!e) {
        set((s) => ({ agent: { ...s.agent, version: row.version } }));
      }
    } else {
      const { data, error: e } = await supabaseExternal
        .from('agents')
        .insert(row)
        .select('id, workspace_id')
        .single();
      error = e;
      editadoDurante = get().agent !== agent;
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

    const now = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    set({
      isSaving: false,
      isDirty: Boolean(error) || editadoDurante,
      lastSaved: error ? undefined : now,
      // Avisa o layout (que tem o React Query) que as chaves ficaram velhas.
      ...(error ? {} : { savedSignal: get().savedSignal + 1 }),
    });

    if (error) {
      logger.error('[agentBuilder] falha ao salvar o agente', { error: error.message });
      toast.error('O agente não foi salvo', { description: error.message });
    }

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
            workspace_id: workspaceDoAgente,
            user_id: user.id,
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
            // supabase-js devolve o erro na resposta, nao rejeita a promise.
            ({ error: erroVersao }) => {
              if (!erroVersao) return;
              logger.error('Falha ao gravar agent_versions', {
                agentId,
                error: erroVersao.message,
              });
            },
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
    if (!agent.id) throw new Error('Salve o agente antes de versionar o prompt.');
    const pv = await criarVersaoAtiva(agent.id, {
      version: proximaVersao(promptVersions),
      content: agent.system_prompt,
      change_summary: summary,
    });
    set((s) => ({
      promptVersions: [...s.promptVersions.map((v) => ({ ...v, is_active: false })), pv],
      agent: { ...s.agent, system_prompt_version: pv.version },
    }));
  },

  loadPromptVersions: async () => {
    const agentId = get().agent.id;
    if (!agentId) {
      set({ promptVersions: [] });
      return;
    }
    const { data, error } = await supabaseExternal
      .from('prompt_versions')
      .select('*')
      .eq('agent_id', agentId)
      .order('version', { ascending: true });
    if (error) throw error;
    // Trocou de agente durante a leitura: a lista que chegou é do anterior.
    if (get().agent.id !== agentId) return;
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
  },

  activatePromptVersion: async (versionId: string) => {
    const { promptVersions, agent } = get();
    const target = promptVersions.find((v) => v.id === versionId);
    if (!target || !agent.id) throw new Error('Versão de prompt não encontrada.');

    const { data, error } = await supabaseExternal
      .from('prompt_versions')
      .update({ is_active: true })
      .eq('id', versionId)
      .select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('Você não tem permissão para ativar esta versão.');
    await desativarOutras(agent.id, versionId);

    set((s) => ({
      promptVersions: s.promptVersions.map((v) => ({ ...v, is_active: v.id === versionId })),
      agent: { ...s.agent, system_prompt: target.content, system_prompt_version: target.version },
      isDirty: true,
    }));
  },

  rollbackToVersion: async (versionId: string) => {
    const { promptVersions, agent } = get();
    const target = promptVersions.find((v) => v.id === versionId);
    if (!target || !agent.id) throw new Error('Versão de prompt não encontrada.');

    // A rollback in prompt versioning creates a NEW version with the old content
    // to maintain a clean linear audit trail.
    const pv = await criarVersaoAtiva(agent.id, {
      version: proximaVersao(promptVersions),
      content: target.content,
      change_summary: `Rollback para v${target.version} (${target.change_summary.slice(0, 30)}...)`,
    });
    set((s) => ({
      promptVersions: [...s.promptVersions.map((v) => ({ ...v, is_active: false })), pv],
      agent: { ...s.agent, system_prompt: target.content, system_prompt_version: pv.version },
      // O prompt antigo voltou para o editor, mas a linha do agente só muda no "Salvar".
      isDirty: true,
    }));
    audit.agentUpdated(agent.id, ['prompt_rollback']);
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
