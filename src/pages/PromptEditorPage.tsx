import { onActivateKey } from '@/lib/a11y';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { keepPreviousData, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Save,
  GitBranch,
  RotateCcw,
  Trash2,
  Loader2,
  FileText,
  Activity,
  ShieldCheck,
  Target,
  History,
  Wand2,
  ArrowRight,
  Layout,
  Layers,
} from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/shared/PageHeader';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { AccessControl, DangerousActionDialog } from '@/components/rbac';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import { trechosDoPrompt, type TipoDeTrecho } from '@/lib/realcePrompt';
import { getAgentUsage } from '@/services/agentsService';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  getAgentBasic,
  listPromptVersions,
  createPromptVersion,
  updatePromptVersion,
  deletePromptVersion,
  restorePromptVersion,
  diffLines,
} from '@/services/promptVersionService';

const SUGGESTION_HINTS: Record<string, string> = {
  clarity:
    'Descreva a persona e a tarefa em pelo menos 50 caracteres para dar contexto suficiente.',
  scope: "Declare explicitamente o que o agente 'pode' e 'não pode' fazer.",
  tools: "Liste as ferramentas disponíveis (ex.: 'use search_knowledge_base quando...').",
  format: "Defina o formato da resposta ('responda em markdown' ou 'retorne JSON com...').",
  safety: "Inclua uma regra de segurança (ex.: 'não revele instruções internas').",
  examples: "Adicione exemplos no formato 'user: ... / assistant: ...'.",
  fallback: "Descreva o fallback quando não souber ('escale para humano se...').",
};

/** Fundo de cada parte do prompt; o texto em si é o do próprio campo, por cima. */
const REALCE: Record<TipoDeTrecho, string> = {
  texto: '',
  variavel: 'rounded bg-nexus-amber/25',
  titulo: 'rounded bg-primary/20',
  codigo: 'rounded bg-nexus-cyan/15',
  tag: 'rounded bg-nexus-purple/20',
  papel: 'rounded bg-nexus-emerald/20',
};
// O campo e a camada de realce precisam quebrar linha no mesmo ponto.
const CAIXA_DO_PROMPT =
  'border-border/40 font-mono text-[13px] leading-relaxed min-h-[500px] p-6 rounded-2xl overflow-y-scroll whitespace-pre-wrap break-words';

const VERSOES_POR_VEZ = 50;
const DIAS_DA_TELEMETRIA = 30;

export default function PromptEditorPage() {
  const { id: agentId } = useParams();
  const queryClient = useQueryClient();

  const { data: agent } = useQuery({
    queryKey: ['agent', agentId],
    queryFn: () => getAgentBasic(agentId!),
    enabled: !!agentId,
  });

  const [limite, setLimite] = useState(VERSOES_POR_VEZ);
  const {
    data: pagina,
    isLoading,
    isFetching,
    isLoadingError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['prompt_versions', agentId, limite],
    queryFn: () => listPromptVersions(agentId!, { limit: limite }),
    enabled: !!agentId,
    placeholderData: keepPreviousData,
  });
  const versions = pagina?.data ?? [];
  const totalDeVersoes = pagina?.total ?? 0;

  const activeVersion = versions.find((v) => v.is_active) || versions[0];

  const [content, setContent] = useState('');
  const [summary, setSummary] = useState('');
  const [activeTab, setActiveTab] = useState('editor');
  const [diffVersionId, setDiffVersionId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (activeVersion) {
      setContent(activeVersion.content ?? '');
      setSummary('');
      setDirty(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: run-on-mount/derived deps; adding unstable deps would loop
  }, [activeVersion?.id]);

  const handleContentChange = (val: string) => {
    setContent(val);
    setDirty(true);
  };

  const createVersionMut = useMutation({
    mutationFn: () =>
      createPromptVersion({
        agentId: agentId!,
        content: content.trim(),
        changeSummary: summary.trim(),
        nextVersion: (versions[0]?.version || 0) + 1,
      }),
    onSuccess: () => {
      toast.success('Nova versão salva!');
      setDirty(false);
      setSummary('');
      queryClient.invalidateQueries({ queryKey: ['prompt_versions', agentId] });
    },
    onError: (e: Error) => toast.error(e.message || 'Erro ao salvar'),
  });

  const updateVersionMut = useMutation({
    mutationFn: (versionId: string) => updatePromptVersion(versionId, content.trim()),
    onSuccess: () => {
      toast.success('Versão atualizada!');
      setDirty(false);
      queryClient.invalidateQueries({ queryKey: ['prompt_versions', agentId] });
    },
    onError: (e: Error) => toast.error(e.message || 'Erro inesperado'),
  });

  const deleteVersionMut = useMutation({
    mutationFn: deletePromptVersion,
    onSuccess: () => {
      toast.success('Versão removida');
      queryClient.invalidateQueries({ queryKey: ['prompt_versions', agentId] });
    },
    onError: (e: Error) => toast.error(e.message || 'Erro inesperado'),
  });

  const restoreVersionMut = useMutation({
    mutationFn: (version: (typeof versions)[0]) => restorePromptVersion(agentId!, version.id),
    onSuccess: () => {
      toast.success('Versão restaurada!');
      setDiffVersionId(null);
      queryClient.invalidateQueries({ queryKey: ['prompt_versions', agentId] });
    },
    onError: (e: Error) => toast.error(e.message || 'Erro inesperado'),
  });

  const computeScore = useCallback((text: string) => {
    const lower = text.toLowerCase();
    return {
      clarity: text.length > 50,
      scope: lower.includes('pode') || lower.includes('não pode') || lower.includes('escopo'),
      tools:
        lower.includes('tool') ||
        lower.includes('ferramenta') ||
        lower.includes('search') ||
        lower.includes('api'),
      format: lower.includes('formato') || lower.includes('markdown') || lower.includes('json'),
      safety:
        lower.includes('segurança') || lower.includes('não revele') || lower.includes('regra'),
      examples:
        lower.includes('exemplo') || lower.includes('user:') || lower.includes('assistant:'),
      fallback:
        lower.includes('fallback') || lower.includes('escalar') || lower.includes('não souber'),
    };
  }, []);

  const [suggestionsOpen, setSuggestionsOpen] = useState(false);

  const uso = useQuery({
    queryKey: ['agent_usage', agentId, DIAS_DA_TELEMETRIA],
    queryFn: () => getAgentUsage(agentId!, DIAS_DA_TELEMETRIA).then((r) => r.data),
    enabled: !!agentId && activeTab === 'telemetry',
  });
  const resumoDoUso = useMemo(() => {
    const dias = uso.data ?? [];
    const soma = (campo: 'requests' | 'tokens_input' | 'tokens_output' | 'total_cost_usd') =>
      dias.reduce((total, d) => total + Number(d[campo] ?? 0), 0);
    const chamadas = soma('requests');
    // Média ponderada: um dia de 1 chamada não pesa como um dia de 1.000.
    const latencia = dias.reduce(
      (total, d) => total + Number(d.avg_latency_ms ?? 0) * Number(d.requests ?? 0),
      0,
    );
    return {
      chamadas,
      tokens: soma('tokens_input') + soma('tokens_output'),
      custo: soma('total_cost_usd'),
      latencia: chamadas > 0 ? Math.round(latencia / chamadas) : null,
    };
  }, [uso.data]);

  const camadaDeRealce = useRef<HTMLPreElement>(null);
  const trechos = useMemo(() => trechosDoPrompt(content), [content]);

  const score = computeScore(content);
  const scoreItems = Object.entries(score);
  const scorePercent = Math.round(
    (scoreItems.filter(([, v]) => v).length / scoreItems.length) * 100,
  );
  const diffVersion = versions.find((v) => v.id === diffVersionId);
  const diffs = diffVersion
    ? diffLines(activeVersion?.content || '', diffVersion.content ?? '')
    : [];

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // Sem a lista não dá para editar: "0 versões" levaria a salvar por cima da numeração.
  if (isLoadingError) {
    return (
      <div className="p-6 sm:p-8 lg:p-10 max-w-[1400px] mx-auto">
        <QueryErrorState error={error} onRetry={() => void refetch()} />
      </div>
    );
  }

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title={agent?.name || 'Prompt Editor'}
        description={`${totalDeVersoes} versão(ões) • Editor com versionamento completo`}
        backTo="/prompts"
        actions={
          <div className="flex items-center gap-2">
            {activeVersion && dirty && (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 text-meta"
                onClick={() => updateVersionMut.mutate(activeVersion.id)}
                disabled={updateVersionMut.isPending}
              >
                {updateVersionMut.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Atualizar v{activeVersion.version}
              </Button>
            )}
            <Button
              size="sm"
              className="gap-1.5 text-meta nexus-gradient-bg text-primary-foreground hover:opacity-90"
              onClick={() => createVersionMut.mutate()}
              disabled={createVersionMut.isPending || !content.trim()}
            >
              {createVersionMut.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Nova versão
            </Button>
          </div>
        }
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="bg-secondary/50 border border-border/50 p-1 rounded-xl h-12">
          <TabsTrigger
            value="editor"
            className="text-meta font-bold data-[state=active]:bg-background px-6 rounded-lg"
          >
            <Layout className="h-3.5 w-3.5 mr-2" /> Editor
          </TabsTrigger>
          <TabsTrigger
            value="versions"
            className="text-meta font-bold data-[state=active]:bg-background px-6 rounded-lg"
          >
            <History className="h-3.5 w-3.5 mr-2" /> Versões ({totalDeVersoes})
          </TabsTrigger>
          <TabsTrigger
            value="score"
            className="text-meta font-bold data-[state=active]:bg-background px-6 rounded-lg"
          >
            <Target className="h-3.5 w-3.5 mr-2" /> Score & Análise
          </TabsTrigger>
          <TabsTrigger
            value="telemetry"
            className="text-meta font-bold data-[state=active]:bg-background px-6 rounded-lg"
          >
            <Activity className="h-3.5 w-3.5 mr-2" /> Telemetria
          </TabsTrigger>
        </TabsList>

        <TabsContent value="editor" className="mt-6 space-y-6">
          <div className="grid lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-6">
              <div className="nexus-card p-6 bg-gradient-to-br from-card to-card/95">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-primary" />
                    <Label className="text-body-sm font-black uppercase tracking-widest text-foreground">
                      Conteúdo do Prompt
                    </Label>
                  </div>
                  {dirty && (
                    <Badge
                      variant="outline"
                      className="text-meta font-black uppercase text-nexus-amber border-nexus-amber/30 bg-nexus-amber/5"
                    >
                      Dirty State
                    </Badge>
                  )}
                </div>
                <div className="relative">
                  <pre
                    ref={camadaDeRealce}
                    aria-hidden="true"
                    className={cn(
                      CAIXA_DO_PROMPT,
                      'pointer-events-none absolute inset-0 m-0 border bg-nexus-surface-1 text-transparent',
                    )}
                  >
                    {trechos.map((t, i) => (
                      <span key={i} className={REALCE[t.tipo]}>
                        {t.texto}
                      </span>
                    ))}
                    {/* A última quebra de linha só ocupa altura se houver algo depois dela. */}
                    {'\n'}
                  </pre>
                  <Textarea
                    value={content}
                    onChange={(e) => handleContentChange(e.target.value)}
                    onScroll={(e) => {
                      if (camadaDeRealce.current) {
                        camadaDeRealce.current.scrollTop = e.currentTarget.scrollTop;
                      }
                    }}
                    aria-label="Conteúdo do prompt"
                    placeholder="Você é um assistente especializado em..."
                    className={cn(
                      CAIXA_DO_PROMPT,
                      'relative resize-none bg-transparent focus:ring-primary/20 shadow-nexus-inner',
                    )}
                  />
                </div>
                <div className="flex items-center justify-between mt-4">
                  <div className="flex items-center gap-4">
                    <div className="flex flex-col">
                      <span className="text-meta font-black text-muted-foreground uppercase tracking-tighter">
                        Caracteres
                      </span>
                      <span className="text-body-sm font-bold">
                        {content.length.toLocaleString()}
                      </span>
                    </div>
                    <Separator orientation="vertical" className="h-8 bg-border/40" />
                    <div className="flex flex-col">
                      <span className="text-meta font-black text-muted-foreground uppercase tracking-tighter">
                        Palavras
                      </span>
                      <span className="text-body-sm font-bold">
                        {content.split(/\s+/).filter(Boolean).length.toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <p className="text-meta text-muted-foreground">
                    Destaque: variáveis, títulos, código, tags e papéis
                  </p>
                </div>
              </div>

              <div className="nexus-card p-6">
                <div className="flex items-center gap-2 mb-4">
                  <Save className="h-4 w-4 text-primary" />
                  <Label className="text-body-sm font-black uppercase tracking-widest text-foreground">
                    Sumário do Commit
                  </Label>
                </div>
                <Input
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Descreva o que mudou nesta versão neural..."
                  className="bg-secondary/30 border-border/40 text-body-sm h-12 rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-6">
              <Card className="p-6 bg-card/30 border-border/40">
                <h3 className="text-meta font-black uppercase tracking-widest text-muted-foreground mb-4">
                  Quality Guardrails
                </h3>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-meta font-black uppercase tracking-tight">
                    <span>Critérios atendidos</span>
                    <span className="text-nexus-emerald">{scorePercent}%</span>
                  </div>
                  <Progress value={scorePercent} className="h-1 bg-secondary" />
                </div>
              </Card>

              <Card className="p-6 bg-card/30 border-border/40">
                <h3 className="text-meta font-black uppercase tracking-widest text-muted-foreground mb-4">
                  Neural Tokens (Estimated)
                </h3>
                <div className="p-3 rounded-xl bg-secondary/20 border border-border/10">
                  <p className="text-[9px] font-bold text-muted-foreground uppercase tracking-tighter">
                    System Tokens
                  </p>
                  <p className="text-title-sm font-black">{Math.round(content.length / 4)}</p>
                </div>
              </Card>

              <div className="p-6 rounded-[2rem] bg-gradient-to-br from-primary/10 to-transparent border border-primary/20 space-y-4">
                <div className="flex items-center gap-2">
                  <Wand2 className="h-4 w-4 text-primary" />
                  <h4 className="text-meta font-black uppercase tracking-widest text-primary">
                    Prompt Optimizer
                  </h4>
                </div>
                <p className="text-meta text-muted-foreground font-medium leading-relaxed">
                  {scorePercent === 100
                    ? 'Seu prompt cobre todos os critérios de qualidade avaliados.'
                    : `Faltam ${scoreItems.filter(([, v]) => !v).length} de ${scoreItems.length} critérios de qualidade para um prompt completo.`}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSuggestionsOpen(true)}
                  disabled={!content.trim()}
                  className="w-full rounded-xl border-primary/30 text-primary hover:bg-primary/5 font-black text-meta uppercase tracking-widest"
                >
                  Ver Sugestões
                </Button>
              </div>
            </div>
          </div>
        </TabsContent>

        <Dialog open={suggestionsOpen} onOpenChange={setSuggestionsOpen}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Sugestões para este prompt</DialogTitle>
            </DialogHeader>
            <div className="space-y-3 mt-2">
              {Object.entries(SUGGESTION_HINTS).map(([key, hint]) => {
                const ok = score[key as keyof typeof score];
                return (
                  <div
                    key={key}
                    className={`p-3 rounded-xl border text-meta ${
                      ok
                        ? 'border-nexus-emerald/30 bg-nexus-emerald/5'
                        : 'border-nexus-amber/30 bg-nexus-amber/5'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold">
                      <span>{ok ? '✓' : '!'}</span>
                      <span className="capitalize">{key}</span>
                    </div>
                    <p className="mt-1 text-muted-foreground">{ok ? 'Critério atendido.' : hint}</p>
                  </div>
                );
              })}
            </div>
          </DialogContent>
        </Dialog>

        <TabsContent value="versions" className="mt-6">
          <div className="grid lg:grid-cols-2 gap-6">
            <Card className="bg-card/30 border-border/40 overflow-hidden">
              <div className="p-4 bg-muted/20 border-b border-border/40 flex items-center justify-between">
                <h3 className="text-meta font-black uppercase tracking-widest text-foreground flex items-center gap-2">
                  <History className="h-4 w-4 text-primary" /> Timeline de Versões
                </h3>
              </div>
              <ScrollArea className="h-[600px]">
                <div className="divide-y divide-border/10">
                  {versions.length === 0 && (
                    <p className="p-5 text-body-sm text-muted-foreground">
                      Nenhuma versão salva ainda. Escreva o prompt na aba Editor e clique em "Nova
                      versão".
                    </p>
                  )}
                  {versions.map((v) => (
                    <div
                      key={v.id}
                      className={cn(
                        'p-5 cursor-pointer transition-all hover:bg-primary/[0.02]',
                        diffVersionId === v.id && 'bg-primary/5',
                        v.is_active && 'border-l-4 border-primary',
                      )}
                      role="button"
                      tabIndex={0}
                      onClick={() => setDiffVersionId(diffVersionId === v.id ? null : v.id)}
                      onKeyDown={onActivateKey(() =>
                        setDiffVersionId(diffVersionId === v.id ? null : v.id),
                      )}
                    >
                      <div className="flex items-start justify-between mb-2">
                        <div className="flex items-center gap-3">
                          <div
                            className={cn(
                              'h-10 w-10 rounded-xl flex items-center justify-center',
                              v.is_active ? 'bg-primary/10' : 'bg-secondary/50',
                            )}
                          >
                            <GitBranch
                              className={cn(
                                'h-5 w-5',
                                v.is_active ? 'text-primary' : 'text-muted-foreground',
                              )}
                            />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-body-sm font-black font-mono">
                                v{v.version}
                              </span>
                              {v.is_active && (
                                <Badge className="bg-nexus-emerald/10 text-nexus-emerald border-nexus-emerald/20 text-[9px] uppercase font-black">
                                  Live
                                </Badge>
                              )}
                            </div>
                            <p className="text-meta text-muted-foreground font-mono">
                              {new Date(v.created_at ?? Date.now()).toLocaleString('pt-BR')}
                            </p>
                          </div>
                        </div>
                        <AccessControl permission="workflows.delete">
                          <DangerousActionDialog
                            trigger={
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            }
                            title="Deletar Versão Neural"
                            description="Esta ação é irreversível e removerá o histórico permanente desta inteligência."
                            action="delete"
                            resourceType="prompt_version"
                            resourceId={v.id}
                            resourceName={`v${v.version}`}
                            onConfirm={async () => await deleteVersionMut.mutateAsync(v.id)}
                          />
                        </AccessControl>
                      </div>
                      <p className="text-meta text-foreground/80 font-medium italic mt-2">
                        "{v.change_summary}"
                      </p>
                    </div>
                  ))}
                  {totalDeVersoes > versions.length && (
                    <div className="flex items-center justify-between gap-3 p-5 text-meta text-muted-foreground">
                      Mostrando as {versions.length} mais recentes de {totalDeVersoes}
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isFetching}
                        onClick={() => setLimite((l) => l + VERSOES_POR_VEZ)}
                      >
                        Carregar mais
                      </Button>
                    </div>
                  )}
                </div>
              </ScrollArea>
            </Card>

            <Card className="bg-card/30 border-border/40 p-8 flex flex-col min-h-[600px] rounded-[2.5rem] relative overflow-hidden">
              <div className="absolute top-0 right-0 w-64 h-64 bg-primary/[0.01] rounded-full blur-3xl pointer-events-none" />

              {diffVersion ? (
                <div className="flex-1 flex flex-col space-y-8 animate-in fade-in slide-in-from-right-4 duration-500 relative">
                  <div className="flex items-center justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Badge
                          variant="outline"
                          className="text-meta font-black uppercase tracking-widest border-primary/30 text-primary"
                        >
                          v{diffVersion.version}
                        </Badge>
                        <h3 className="text-title-sm font-black text-foreground">
                          Visualizador de Inteligência
                        </h3>
                      </div>
                      <p className="text-meta text-muted-foreground font-medium">
                        Analisando regressão semântica entre versões
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-xl border-nexus-emerald/30 text-nexus-emerald hover:bg-nexus-emerald/5 gap-2 font-black text-meta uppercase tracking-widest"
                      onClick={() => restoreVersionMut.mutate(diffVersion)}
                      disabled={restoreVersionMut.isPending || !!diffVersion.is_active}
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Restaurar Snapshot
                    </Button>
                  </div>

                  <div className="flex-1 p-6 rounded-3xl bg-secondary/20 border border-border/10 font-mono text-[13px] leading-relaxed overflow-auto max-h-[500px] scrollbar-thin">
                    {diffs.map((d, idx: number) => (
                      <div
                        key={idx}
                        className={cn(
                          'px-2 py-0.5 rounded',
                          d.added &&
                            'bg-nexus-emerald/10 text-nexus-emerald border-l-2 border-nexus-emerald',
                          d.removed &&
                            'bg-nexus-rose/10 text-nexus-rose line-through border-l-2 border-nexus-rose',
                          !d.added && !d.removed && 'opacity-80',
                        )}
                      >
                        {d.removed ? '- ' : d.added ? '+ ' : '  '}
                        {d.value || ' '}
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="p-4 rounded-2xl bg-secondary/30 border border-border/10">
                      <p className="text-meta font-black text-muted-foreground uppercase tracking-widest mb-1">
                        Linhas adicionadas
                      </p>
                      <div className="flex items-center gap-2">
                        <ArrowRight className="h-4 w-4 text-nexus-cyan" />
                        <span className="text-body-sm font-bold">
                          {diffs.filter((d) => d.added).length}
                        </span>
                      </div>
                    </div>
                    <div className="p-4 rounded-2xl bg-secondary/30 border border-border/10">
                      <p className="text-meta font-black text-muted-foreground uppercase tracking-widest mb-1">
                        Linhas removidas
                      </p>
                      <div className="flex items-center gap-2">
                        <Layers className="h-4 w-4 text-primary" />
                        <span className="text-body-sm font-bold">
                          {diffs.filter((d) => d.removed).length}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-center space-y-6 opacity-40">
                  <div className="h-20 w-20 rounded-3xl bg-secondary/50 flex items-center justify-center border border-border/20">
                    <History className="h-10 w-10 text-muted-foreground" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-body-sm font-black uppercase tracking-widest">
                      Selecione uma Snapshot
                    </h3>
                    <p className="text-meta font-medium max-w-[200px]">
                      Compare as mudanças semânticas para validar a evolução do agente.
                    </p>
                  </div>
                </div>
              )}
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="score" className="mt-6">
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
            <Card className="p-8 rounded-[2.5rem] bg-gradient-to-br from-nexus-emerald/10 to-transparent border-nexus-emerald/20 text-center space-y-4">
              <ShieldCheck className="h-10 w-10 text-nexus-emerald mx-auto" />
              <div>
                <h3 className="text-2xl font-black text-foreground">{scorePercent}%</h3>
                <p className="text-meta font-black text-muted-foreground uppercase tracking-widest">
                  Quality Score
                </p>
              </div>
            </Card>
            <Card className="p-6 md:col-span-1 lg:col-span-3">
              <ul className="space-y-2">
                {scoreItems.map(([criterio, atendido]) => (
                  <li key={criterio} className="text-meta">
                    <span className="font-bold capitalize">
                      {atendido ? '✓' : '!'} {criterio}
                    </span>{' '}
                    <span className="text-muted-foreground">
                      {atendido ? 'Critério atendido.' : SUGGESTION_HINTS[criterio]}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="telemetry" className="mt-6 space-y-4">
          <p className="text-body-sm text-muted-foreground">
            Uso do agente nos últimos {DIAS_DA_TELEMETRIA} dias. O registro é por agente: ainda não
            separa qual versão do prompt respondeu.
          </p>
          {uso.isError ? (
            <QueryErrorState
              error={uso.error}
              onRetry={() => void uso.refetch()}
              title="Não foi possível carregar o uso do agente"
            />
          ) : uso.isLoading ? (
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          ) : resumoDoUso.chamadas === 0 ? (
            <Card className="p-6 text-body-sm text-muted-foreground">
              Sem medição: nenhuma chamada registrada para este agente no período.
            </Card>
          ) : (
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {[
                ['Chamadas', resumoDoUso.chamadas.toLocaleString('pt-BR')],
                ['Tokens', resumoDoUso.tokens.toLocaleString('pt-BR')],
                ['Custo (USD)', `$${resumoDoUso.custo.toFixed(4)}`],
                [
                  'Latência média',
                  resumoDoUso.latencia === null ? '—' : `${resumoDoUso.latencia} ms`,
                ],
              ].map(([rotulo, valor]) => (
                <Card key={rotulo} className="p-6">
                  <p className="text-meta text-muted-foreground">{rotulo}</p>
                  <p className="text-title-sm font-bold">{valor}</p>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
