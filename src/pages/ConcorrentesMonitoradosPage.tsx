/**
 * ConcorrentesMonitoradosPage — lista administrada das fontes do radar de concorrentes
 * (plano de IA, etapas 495 a 497).
 *
 * Cada fonte tem uma chave por tipo de coleta e três estados: ativa, pausada e retirada.
 * Retirar não apaga. As regras são garantidas no banco pelas funções `radar_fonte*`;
 * a tela só mostra o que o banco aceita.
 */
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ArchiveRestore,
  ArchiveX,
  ClipboardList,
  History,
  Info,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  Radar,
  TriangleAlert,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { EmptyState } from '@/components/shared/EmptyState';
import {
  RADAR_COLETAS,
  RADAR_TIPOS,
  TETO_SEGUIDORES_MAX,
  TETO_SEGUIDORES_MIN,
  coletaPermitida,
  lerListaColada,
  rotuloDoTipo,
  type RadarColeta,
  type RadarFonte,
  type RadarFonteEstado,
  type RadarFonteTipo,
} from '@/lib/radarFontes';
import {
  RADAR_AUSENTE,
  RADAR_SEM_PERMISSAO,
  RadarErro,
  radarFontesService,
} from '@/services/radarFontesService';

const CHAVE = ['radar-fontes'];

type Filtro = 'todos' | RadarFonteEstado;

const ROTULO_ESTADO: Record<RadarFonteEstado, string> = {
  ativo: 'Ativa',
  pausado: 'Pausada',
  retirado: 'Retirada',
};

const ROTULO_ACAO: Record<string, string> = {
  incluiu: 'Incluída',
  editou: 'Editada',
  pausou: 'Pausada',
  retomou: 'Retomada',
  retirou: 'Retirada',
  reativou: 'Reativada',
};

const FORM_VAZIO = {
  nome: '',
  tipo: 'concorrente_nacional' as RadarFonteTipo,
  instagram: '',
  linkedin: '',
  site: '',
  teto_seguidores: String(TETO_SEGUIDORES_MAX),
  observacao: '',
};

function fmtData(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('pt-BR');
}

function textoDoErro(e: unknown): string {
  return e instanceof Error ? e.message : 'Falha ao falar com o banco.';
}

export default function ConcorrentesMonitoradosPage() {
  const qc = useQueryClient();
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [editando, setEditando] = useState<RadarFonte | 'nova' | null>(null);
  const [form, setForm] = useState(FORM_VAZIO);
  const [colando, setColando] = useState(false);
  const [textoColado, setTextoColado] = useState('');
  const [tipoColado, setTipoColado] = useState<RadarFonteTipo>('concorrente_nacional');
  const [recusadas, setRecusadas] = useState<string[]>([]);
  const [historicoDe, setHistoricoDe] = useState<RadarFonte | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: CHAVE,
    queryFn: () => radarFontesService.listar(),
    retry: false,
  });

  const historico = useQuery({
    queryKey: ['radar-fontes-historico', historicoDe?.id],
    queryFn: () => radarFontesService.historico(historicoDe?.id ?? ''),
    enabled: historicoDe !== null,
    retry: false,
  });

  const codigoErro = error instanceof RadarErro ? error.codigo : null;
  const fontes = useMemo(() => data ?? [], [data]);
  const visiveis = useMemo(
    () => (filtro === 'todos' ? fontes : fontes.filter((f) => f.estado === filtro)),
    [fontes, filtro],
  );
  const total = (estado: RadarFonteEstado) => fontes.filter((f) => f.estado === estado).length;
  const lidas = useMemo(() => lerListaColada(textoColado), [textoColado]);
  const validas = lidas.filter((l) => !l.erro);

  const aposMudar = () => qc.invalidateQueries({ queryKey: CHAVE });

  const salvar = useMutation({
    mutationFn: () =>
      radarFontesService.salvar(editando && editando !== 'nova' ? editando.id : null, {
        nome: form.nome,
        tipo: form.tipo,
        instagram: form.instagram,
        linkedin: form.linkedin,
        site: form.site,
        teto_seguidores: Number(form.teto_seguidores),
        observacao: form.observacao,
      }),
    onSuccess: (fonte) => {
      toast.success(`${fonte.nome} salva na lista.`);
      setEditando(null);
      aposMudar();
    },
    onError: (e) => toast.error(textoDoErro(e)),
  });

  const chavear = useMutation({
    mutationFn: (p: { fonte: RadarFonte; coleta: RadarColeta; ligar: boolean }) =>
      radarFontesService.salvar(p.fonte.id, { [p.coleta]: p.ligar }),
    onSuccess: aposMudar,
    onError: (e) => toast.error(textoDoErro(e)),
  });

  const mudarEstado = useMutation({
    mutationFn: (p: { fonte: RadarFonte; estado: RadarFonteEstado }) =>
      radarFontesService.mudarEstado(p.fonte.id, p.estado),
    onSuccess: (fonte) => {
      toast.success(`${fonte.nome}: ${ROTULO_ESTADO[fonte.estado].toLowerCase()}.`);
      aposMudar();
    },
    onError: (e) => toast.error(textoDoErro(e)),
  });

  const colar = useMutation({
    mutationFn: async () => {
      const falhas: string[] = [];
      let incluidas = 0;
      for (const linha of validas) {
        try {
          await radarFontesService.salvar(null, {
            nome: linha.nome,
            tipo: tipoColado,
            instagram: linha.instagram ?? '',
            linkedin: linha.linkedin ?? '',
            site: linha.site ?? '',
          });
          incluidas += 1;
        } catch (e) {
          falhas.push(`Linha ${linha.linha} (${linha.nome}): ${textoDoErro(e)}`);
        }
      }
      return { incluidas, falhas };
    },
    onSuccess: ({ incluidas, falhas }) => {
      setRecusadas(falhas);
      if (incluidas > 0) toast.success(`${incluidas} fonte(s) incluída(s).`);
      if (falhas.length === 0) {
        setColando(false);
        setTextoColado('');
      }
      aposMudar();
    },
    onError: (e) => toast.error(textoDoErro(e)),
  });

  function abrirNova() {
    setForm(FORM_VAZIO);
    setEditando('nova');
  }

  function abrirEdicao(fonte: RadarFonte) {
    setForm({
      nome: fonte.nome,
      tipo: fonte.tipo,
      instagram: fonte.instagram ?? '',
      linkedin: fonte.linkedin ?? '',
      site: fonte.site ?? '',
      teto_seguidores: String(fonte.teto_seguidores),
      observacao: fonte.observacao ?? '',
    });
    setEditando(fonte);
  }

  function abrirColagem() {
    setRecusadas([]);
    setColando(true);
  }

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-8 max-w-[1440px] mx-auto animate-page-enter">
      <div className="flex items-center gap-4">
        <div className="h-14 w-14 rounded-2xl bg-primary/10 flex items-center justify-center border border-primary/20">
          <Radar className="h-7 w-7 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-heading font-bold text-foreground">
            Concorrentes monitorados
          </h1>
          <p className="text-body-sm text-muted-foreground">
            Quem os agentes acompanham e o que é coletado de cada um. Retirar para a coleta e não
            apaga o que já foi coletado.
          </p>
        </div>
      </div>

      {isLoading && <Skeleton className="h-40 w-full" />}

      {codigoErro === RADAR_AUSENTE && (
        <Card>
          <CardContent className="flex items-center gap-3 py-8 text-body-sm text-muted-foreground">
            <Info className="h-5 w-5" />A lista ainda não foi liberada no banco. Aplique a migration
            <code className="mx-1 rounded bg-muted px-1">
              20261230124000_radar_fontes_monitoradas
            </code>
            para liberar esta tela.
          </CardContent>
        </Card>
      )}

      {codigoErro === RADAR_SEM_PERMISSAO && (
        <Card>
          <CardContent className="flex items-center gap-3 py-8 text-body-sm text-muted-foreground">
            <Info className="h-5 w-5" />
            Só o administrador da plataforma vê e muda esta lista.
          </CardContent>
        </Card>
      )}

      {error && codigoErro !== RADAR_AUSENTE && codigoErro !== RADAR_SEM_PERMISSAO && (
        <Card className="border-destructive/40">
          <CardContent className="flex items-center gap-3 py-8 text-body-sm text-destructive">
            <TriangleAlert className="h-5 w-5" />
            {textoDoErro(error)}
          </CardContent>
        </Card>
      )}

      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            {(['ativo', 'pausado', 'retirado'] as const).map((estado) => (
              <Card key={estado}>
                <CardContent className="py-5">
                  <p className="text-body-sm text-muted-foreground">{ROTULO_ESTADO[estado]}s</p>
                  <p className="text-2xl font-heading font-bold text-foreground">{total(estado)}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={abrirNova}>
              <Plus className="mr-2 h-4 w-4" />
              Adicionar
            </Button>
            <Button variant="outline" onClick={abrirColagem}>
              <ClipboardList className="mr-2 h-4 w-4" />
              Colar lista
            </Button>
            <div className="ml-auto w-48">
              <Select value={filtro} onValueChange={(v) => setFiltro(v as Filtro)}>
                <SelectTrigger aria-label="Filtrar por estado">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todas</SelectItem>
                  <SelectItem value="ativo">Ativas</SelectItem>
                  <SelectItem value="pausado">Pausadas</SelectItem>
                  <SelectItem value="retirado">Retiradas</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {fontes.length === 0 && (
            <EmptyState
              icon={Radar}
              title="Nenhuma fonte na lista"
              description="Inclua um concorrente ou cole uma lista inteira para os agentes começarem a acompanhar."
              actionLabel="Adicionar"
              onAction={abrirNova}
              secondaryLabel="Colar lista"
              onSecondary={abrirColagem}
            />
          )}

          {fontes.length > 0 && visiveis.length === 0 && (
            <Card>
              <CardContent className="py-8 text-body-sm text-muted-foreground">
                Nenhuma fonte neste estado.
              </CardContent>
            </Card>
          )}

          {visiveis.length > 0 && (
            <Card>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Fonte</TableHead>
                      <TableHead>O que é coletado</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visiveis.map((fonte) => (
                      <TableRow key={fonte.id}>
                        <TableCell className="align-top">
                          <p className="font-medium text-foreground">{fonte.nome}</p>
                          <p className="text-body-sm text-muted-foreground">
                            {rotuloDoTipo(fonte.tipo)}
                          </p>
                          <p className="text-body-sm text-muted-foreground">
                            {[
                              fonte.instagram ? `@${fonte.instagram}` : null,
                              fonte.linkedin ? `LinkedIn: ${fonte.linkedin}` : null,
                              fonte.site,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </TableCell>
                        <TableCell className="align-top">
                          <div className="flex flex-wrap gap-x-5 gap-y-2">
                            {RADAR_COLETAS.map((coleta) => {
                              const id = `${fonte.id}-${coleta.chave}`;
                              return (
                                <div key={coleta.chave} className="flex items-center gap-2">
                                  <Switch
                                    id={id}
                                    checked={fonte[coleta.chave]}
                                    disabled={
                                      fonte.estado === 'retirado' ||
                                      chavear.isPending ||
                                      !coletaPermitida(coleta.chave, fonte)
                                    }
                                    onCheckedChange={(ligar) =>
                                      chavear.mutate({ fonte, coleta: coleta.chave, ligar })
                                    }
                                  />
                                  <Label htmlFor={id} className="text-body-sm">
                                    {coleta.rotulo}
                                  </Label>
                                </div>
                              );
                            })}
                          </div>
                          {fonte.coleta_seguidores && (
                            <p className="mt-2 text-body-sm text-muted-foreground">
                              Teto de seguidores: {fonte.teto_seguidores.toLocaleString('pt-BR')}
                            </p>
                          )}
                        </TableCell>
                        <TableCell className="align-top">
                          <Badge variant={fonte.estado === 'ativo' ? 'default' : 'secondary'}>
                            {ROTULO_ESTADO[fonte.estado]}
                          </Badge>
                        </TableCell>
                        <TableCell className="align-top">
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Histórico de ${fonte.nome}`}
                              onClick={() => setHistoricoDe(fonte)}
                            >
                              <History className="h-4 w-4" />
                            </Button>
                            {fonte.estado !== 'retirado' && (
                              <>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label={`Editar ${fonte.nome}`}
                                  onClick={() => abrirEdicao(fonte)}
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  aria-label={
                                    fonte.estado === 'ativo'
                                      ? `Pausar ${fonte.nome}`
                                      : `Retomar ${fonte.nome}`
                                  }
                                  disabled={mudarEstado.isPending}
                                  onClick={() =>
                                    mudarEstado.mutate({
                                      fonte,
                                      estado: fonte.estado === 'ativo' ? 'pausado' : 'ativo',
                                    })
                                  }
                                >
                                  {fonte.estado === 'ativo' ? (
                                    <Pause className="h-4 w-4" />
                                  ) : (
                                    <Play className="h-4 w-4" />
                                  )}
                                </Button>
                                <ConfirmDialog
                                  trigger={
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      aria-label={`Retirar ${fonte.nome}`}
                                    >
                                      <ArchiveX className="h-4 w-4" />
                                    </Button>
                                  }
                                  title={`Retirar ${fonte.nome}?`}
                                  description="A coleta para na hora. Nada do que já foi coletado é apagado, e a fonte pode ser reativada depois."
                                  confirmLabel="Retirar"
                                  cancelLabel="Voltar"
                                  onConfirm={() =>
                                    mudarEstado.mutate({ fonte, estado: 'retirado' })
                                  }
                                />
                              </>
                            )}
                            {fonte.estado === 'retirado' && (
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Reativar ${fonte.nome}`}
                                disabled={mudarEstado.isPending}
                                onClick={() => mudarEstado.mutate({ fonte, estado: 'ativo' })}
                              >
                                <ArchiveRestore className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </>
      )}

      <Dialog open={editando !== null} onOpenChange={(aberto) => !aberto && setEditando(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editando === 'nova' ? 'Adicionar fonte' : 'Editar fonte'}</DialogTitle>
            <DialogDescription>
              Informe pelo menos o Instagram, o LinkedIn ou o site. Ao incluir, concorrente nacional
              entra com postagens, marcados e seguidos ligados; seguidores e comentários entram
              desligados.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="radar-nome">Nome</Label>
              <Input
                id="radar-nome"
                value={form.nome}
                onChange={(e) => setForm({ ...form, nome: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="radar-tipo">Tipo</Label>
              <Select
                value={form.tipo}
                onValueChange={(v) => setForm({ ...form, tipo: v as RadarFonteTipo })}
              >
                <SelectTrigger id="radar-tipo">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RADAR_TIPOS.map((t) => (
                    <SelectItem key={t.valor} value={t.valor}>
                      {t.rotulo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="radar-instagram">Instagram (perfil ou endereço)</Label>
              <Input
                id="radar-instagram"
                value={form.instagram}
                onChange={(e) => setForm({ ...form, instagram: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="radar-linkedin">LinkedIn (página da empresa)</Label>
              <Input
                id="radar-linkedin"
                value={form.linkedin}
                onChange={(e) => setForm({ ...form, linkedin: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="radar-site">Site</Label>
              <Input
                id="radar-site"
                value={form.site}
                onChange={(e) => setForm({ ...form, site: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="radar-teto">
                Teto de seguidores ({TETO_SEGUIDORES_MIN} a {TETO_SEGUIDORES_MAX})
              </Label>
              <Input
                id="radar-teto"
                type="number"
                min={TETO_SEGUIDORES_MIN}
                max={TETO_SEGUIDORES_MAX}
                value={form.teto_seguidores}
                onChange={(e) => setForm({ ...form, teto_seguidores: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="radar-observacao">Observação</Label>
              <Textarea
                id="radar-observacao"
                value={form.observacao}
                onChange={(e) => setForm({ ...form, observacao: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditando(null)}>
              Voltar
            </Button>
            <Button onClick={() => salvar.mutate()} disabled={salvar.isPending}>
              {salvar.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={colando} onOpenChange={setColando}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Colar lista</DialogTitle>
            <DialogDescription>
              Uma fonte por linha. Separe o nome, o Instagram, o LinkedIn e o site com ponto e
              vírgula ou tabulação, em qualquer ordem.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="radar-tipo-colado">Tipo de todas as linhas</Label>
              <Select value={tipoColado} onValueChange={(v) => setTipoColado(v as RadarFonteTipo)}>
                <SelectTrigger id="radar-tipo-colado">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RADAR_TIPOS.map((t) => (
                    <SelectItem key={t.valor} value={t.valor}>
                      {t.rotulo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="radar-lista">Lista</Label>
              <Textarea
                id="radar-lista"
                rows={8}
                value={textoColado}
                onChange={(e) => setTextoColado(e.target.value)}
              />
            </div>
            <p className="text-body-sm text-muted-foreground" aria-live="polite">
              {lidas.length === 0
                ? 'Nenhuma linha lida.'
                : `${validas.length} linha(s) pronta(s) para incluir; ${lidas.length - validas.length} com problema.`}
            </p>
            {lidas
              .filter((l) => l.erro)
              .map((l) => (
                <p key={l.linha} className="text-body-sm text-destructive">
                  Linha {l.linha}: {l.erro}
                </p>
              ))}
            {recusadas.map((r) => (
              <p key={r} className="text-body-sm text-destructive">
                {r}
              </p>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setColando(false)}>
              Voltar
            </Button>
            <Button
              onClick={() => colar.mutate()}
              disabled={colar.isPending || validas.length === 0}
            >
              {colar.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Incluir {validas.length}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={historicoDe !== null}
        onOpenChange={(aberto) => !aberto && setHistoricoDe(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Histórico de {historicoDe?.nome}</DialogTitle>
            <DialogDescription>
              Cada mudança fica registrada e não pode ser alterada.
            </DialogDescription>
          </DialogHeader>
          {historico.isLoading && <Skeleton className="h-24 w-full" />}
          {historico.error && (
            <p className="text-body-sm text-destructive">{textoDoErro(historico.error)}</p>
          )}
          {historico.data && historico.data.length === 0 && (
            <p className="text-body-sm text-muted-foreground">Nenhuma mudança registrada.</p>
          )}
          {historico.data && historico.data.length > 0 && (
            <ul className="space-y-2">
              {historico.data.map((h) => (
                <li key={h.id} className="flex justify-between gap-4 text-body-sm">
                  <span className="text-foreground">{ROTULO_ACAO[h.acao] ?? h.acao}</span>
                  <span className="text-muted-foreground">{fmtData(h.feito_em)}</span>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
