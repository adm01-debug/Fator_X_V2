import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { getWorkspaceInfo } from '@/lib/agentService';
import {
  listManagedSecrets,
  getSecretsSummary,
  registerManagedSecret,
  recordSecretRotation,
  markSecretRetired,
  refreshSecretsStatus,
  SECRET_CATEGORY_LABELS,
  ROTATION_REASON_LABELS,
  SECRET_TEMPLATES,
  getDaysUntilRotation,
  getStatusVariant,
  type ManagedSecret,
  type SecretsSummary,
  type SecretCategory,
  type SecretEnvironment,
  type RotationReason,
} from '@/services/secretsRotationService';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { toast } from 'sonner';
import {
  KeyRound,
  RefreshCw,
  CheckCircle2,
  Clock,
  Archive,
  Plus,
  RotateCw,
  ShieldAlert,
} from 'lucide-react';
import { logger } from '@/lib/logger';
import { MetricCard } from '@/components/shared/MetricCard';
import { PageHeader } from '@/components/shared/PageHeader';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';

export default function SecretsRotationPage() {
  const { user } = useAuth();
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [secrets, setSecrets] = useState<ManagedSecret[]>([]);
  const [summary, setSummary] = useState<SecretsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [filterEnv, setFilterEnv] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');

  // Register dialog
  const [registerOpen, setRegisterOpen] = useState(false);
  const [regName, setRegName] = useState('');
  const [regCategory, setRegCategory] = useState<SecretCategory>('api_key');
  const [regProvider, setRegProvider] = useState('');
  const [regEnv, setRegEnv] = useState<SecretEnvironment>('prod');
  const [regInterval, setRegInterval] = useState(90);
  const [regNotes, setRegNotes] = useState('');

  // Rotate dialog
  const [rotateSecret, setRotateSecret] = useState<ManagedSecret | null>(null);
  const [rotateReason, setRotateReason] = useState<RotationReason>('scheduled');
  const [rotateNotes, setRotateNotes] = useState('');

  const load = useCallback(async (wsId: string) => {
    setLoading(true);
    try {
      const [list, sum] = await Promise.all([listManagedSecrets(wsId), getSecretsSummary(wsId)]);
      setSecrets(list);
      setSummary(sum);
    } catch (err) {
      logger.error('Failed to load secrets:', err);
      toast.error('Falha ao carregar secrets');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    getWorkspaceInfo().then(async (info) => {
      if (!info) return;
      const { getWorkspaceIdForUser } = await import('@/services/workspaceContextService');
      const wsId = await getWorkspaceIdForUser(user.id);
      if (wsId) {
        setWorkspaceId(wsId);
        load(wsId);
      }
    });
  }, [user, load]);

  const handleRefreshStatus = async () => {
    try {
      if (!workspaceId) return;
      const r = await refreshSecretsStatus(workspaceId);
      toast.success(`${r.marked_overdue} em atraso, ${r.marked_pending} a vencer em 7 dias`);
      load(workspaceId);
    } catch {
      toast.error('Falha ao atualizar status');
    }
  };

  const handleRegister = async () => {
    if (!workspaceId || !regName.trim()) return;
    try {
      await registerManagedSecret({
        workspace_id: workspaceId,
        name: regName.trim(),
        category: regCategory,
        provider: regProvider.trim() || undefined,
        environment: regEnv,
        rotation_interval_days: regInterval,
        notes: regNotes.trim() || undefined,
      });
      toast.success('Secret cadastrado');
      setRegisterOpen(false);
      setRegName('');
      setRegProvider('');
      setRegNotes('');
      setRegInterval(90);
      load(workspaceId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro';
      toast.error(`Falha: ${msg}`);
    }
  };

  const applyTemplate = (tpl: (typeof SECRET_TEMPLATES)[number]) => {
    setRegName(tpl.name);
    setRegCategory(tpl.category);
    setRegInterval(tpl.rotation_interval_days);
    if (tpl.provider) setRegProvider(tpl.provider);
  };

  const handleRotate = async () => {
    if (!rotateSecret) return;
    try {
      await recordSecretRotation(rotateSecret.id, rotateReason, rotateNotes.trim() || undefined);
      toast.success('Rotação registrada');
      setRotateSecret(null);
      setRotateNotes('');
      setRotateReason('scheduled');
      if (workspaceId) load(workspaceId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro';
      toast.error(`Falha: ${msg}`);
    }
  };

  const handleRetire = async (secret: ManagedSecret) => {
    try {
      await markSecretRetired(secret.id);
      toast.success('Secret aposentado');
      if (workspaceId) load(workspaceId);
    } catch {
      toast.error('Falha ao aposentar');
    }
  };

  const filtered = secrets.filter(
    (s) =>
      (filterCategory === 'all' || s.category === filterCategory) &&
      (filterEnv === 'all' || s.environment === filterEnv) &&
      (filterStatus === 'all' || s.status === filterStatus),
  );

  return (
    <div className="container py-8 max-w-7xl space-y-6 animate-page-enter">
      <PageHeader
        title="Rotação de Secrets"
        leading={<KeyRound className="h-7 w-7 text-primary" />}
        description="Inventário e cadência de rotação de credenciais — SOC2 CC6.1 / ISO 27001 A.9.2.4"
        actions={
          <>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={handleRefreshStatus}>
                <RefreshCw className="h-4 w-4 mr-1.5" /> Atualizar status
              </Button>
              <Dialog open={registerOpen} onOpenChange={setRegisterOpen}>
                <DialogTrigger asChild>
                  <Button size="sm">
                    <Plus className="h-4 w-4 mr-1.5" /> Novo secret
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-w-xl">
                  <DialogHeader>
                    <DialogTitle>Cadastrar secret gerenciado</DialogTitle>
                    <DialogDescription>
                      Apenas metadata é armazenada. Valores reais ficam em Vault/Cloud Secrets.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-4">
                    <div>
                      <Label>Templates</Label>
                      <div className="flex flex-wrap gap-1.5 mt-1.5">
                        {SECRET_TEMPLATES.map((t) => (
                          <Button
                            key={t.name}
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => applyTemplate(t)}
                            className="h-7 text-meta"
                          >
                            {t.name} ({t.rotation_interval_days}d)
                          </Button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <Label htmlFor="secretsrotationpage-nome">Nome *</Label>
                        <Input
                          id="secretsrotationpage-nome"
                          value={regName}
                          onChange={(e) => setRegName(e.target.value)}
                          placeholder="OpenAI API Key"
                        />
                      </div>
                      <div>
                        <Label htmlFor="secretsrotationpage-provedor">Provedor</Label>
                        <Input
                          id="secretsrotationpage-provedor"
                          value={regProvider}
                          onChange={(e) => setRegProvider(e.target.value)}
                          placeholder="OpenAI"
                        />
                      </div>
                      <div>
                        <Label>Categoria</Label>
                        <Select
                          value={regCategory}
                          onValueChange={(v) => setRegCategory(v as SecretCategory)}
                        >
                          <SelectTrigger aria-label="Categoria">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {Object.entries(SECRET_CATEGORY_LABELS).map(([k, v]) => (
                              <SelectItem key={k} value={k}>
                                {v}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label>Ambiente</Label>
                        <Select
                          value={regEnv}
                          onValueChange={(v) => setRegEnv(v as SecretEnvironment)}
                        >
                          <SelectTrigger aria-label="Ambiente">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="prod">Produção</SelectItem>
                            <SelectItem value="staging">Staging</SelectItem>
                            <SelectItem value="dev">Dev</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="col-span-2">
                        <Label htmlFor="secretsrotationpage-intervalo-de-rotacao-dias">
                          Intervalo de rotação (dias)
                        </Label>
                        <Input
                          id="secretsrotationpage-intervalo-de-rotacao-dias"
                          type="number"
                          min={1}
                          value={regInterval}
                          onChange={(e) => setRegInterval(parseInt(e.target.value) || 90)}
                        />
                      </div>
                      <div className="col-span-2">
                        <Label htmlFor="secretsrotationpage-notas-2">Notas</Label>
                        <Textarea
                          id="secretsrotationpage-notas-2"
                          value={regNotes}
                          onChange={(e) => setRegNotes(e.target.value)}
                          rows={2}
                        />
                      </div>
                    </div>
                  </div>
                  <DialogFooter>
                    <Button variant="ghost" onClick={() => setRegisterOpen(false)}>
                      Cancelar
                    </Button>
                    <Button onClick={handleRegister} disabled={!regName.trim()}>
                      Cadastrar
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
          </>
        }
      />

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
        <MetricCard
          compact
          title="Total"
          value={summary?.total ?? 0}
          iconNode={<KeyRound className="h-4 w-4" />}
          tone="default"
        />
        <MetricCard
          compact
          title="Overdue"
          value={summary?.overdue ?? 0}
          iconNode={<ShieldAlert className="h-4 w-4" />}
          tone="danger"
          highlight={!!summary?.overdue}
        />
        <MetricCard
          compact
          title="Pendentes"
          value={summary?.pending ?? 0}
          iconNode={<Clock className="h-4 w-4" />}
          tone="warning"
        />
        <MetricCard
          compact
          title="Ativos"
          value={summary?.active ?? 0}
          iconNode={<CheckCircle2 className="h-4 w-4" />}
          tone="success"
        />
        <MetricCard
          compact
          title="Aposentados"
          value={summary?.retired ?? 0}
          iconNode={<Archive className="h-4 w-4" />}
          tone="default"
        />
      </div>

      {/* Filters */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <CardTitle className="text-title-sm">Inventário ({filtered.length})</CardTitle>
            <div className="flex gap-2 flex-wrap">
              <Select value={filterCategory} onValueChange={setFilterCategory}>
                <SelectTrigger className="w-[160px] h-8" aria-label="Filtro de categorias">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas categorias</SelectItem>
                  {Object.entries(SECRET_CATEGORY_LABELS).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filterEnv} onValueChange={setFilterEnv}>
                <SelectTrigger className="w-[140px] h-8" aria-label="Filtro de ambientes">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos ambientes</SelectItem>
                  <SelectItem value="prod">Produção</SelectItem>
                  <SelectItem value="staging">Staging</SelectItem>
                  <SelectItem value="dev">Dev</SelectItem>
                </SelectContent>
              </Select>
              <Select value={filterStatus} onValueChange={setFilterStatus}>
                <SelectTrigger className="w-[140px] h-8" aria-label="Filtro de status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos status</SelectItem>
                  <SelectItem value="overdue">Overdue</SelectItem>
                  <SelectItem value="pending_rotation">Pendente</SelectItem>
                  <SelectItem value="active">Ativo</SelectItem>
                  <SelectItem value="retired">Aposentado</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="text-center py-12 text-muted-foreground text-body-sm">Carregando…</div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground text-body-sm">
              Nenhum secret cadastrado. Comece adicionando suas credenciais críticas.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>Categoria</TableHead>
                  <TableHead>Ambiente</TableHead>
                  <TableHead>Última rotação</TableHead>
                  <TableHead>Próxima rotação</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((s) => {
                  const days = getDaysUntilRotation(s.next_rotation_due);
                  const variant = getStatusVariant(s.status, days);
                  return (
                    <TableRow key={s.id}>
                      <TableCell className="font-medium">
                        <div>{s.name}</div>
                        {s.provider && (
                          <div className="text-meta text-muted-foreground">{s.provider}</div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary" className="font-normal">
                          {SECRET_CATEGORY_LABELS[s.category]}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={s.environment === 'prod' ? 'default' : 'outline'}
                          className="font-normal text-meta"
                        >
                          {s.environment}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-body-sm text-muted-foreground">
                        {s.last_rotated_at
                          ? new Date(s.last_rotated_at).toLocaleDateString('pt-BR')
                          : '—'}
                      </TableCell>
                      <TableCell className="text-body-sm">
                        {s.next_rotation_due ? (
                          <div>
                            <div>{new Date(s.next_rotation_due).toLocaleDateString('pt-BR')}</div>
                            {days !== null && s.status !== 'retired' && (
                              <div
                                className={`text-meta ${days < 0 ? 'text-destructive' : days < 7 ? 'text-nexus-amber' : 'text-muted-foreground'}`}
                              >
                                {days < 0 ? `${Math.abs(days)}d atrasado` : `em ${days}d`}
                              </div>
                            )}
                          </div>
                        ) : (
                          '—'
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant={ROTATION_STATUS[variant].tone} className="font-medium">
                          {ROTATION_STATUS[variant].label}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {s.status !== 'retired' && (
                          <div className="flex justify-end gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-8 px-2 text-meta"
                              onClick={() => setRotateSecret(s)}
                            >
                              <RotateCw className="h-3 w-3 mr-1" /> Rotacionar
                            </Button>
                            <ConfirmDialog
                              trigger={
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-8 px-2 text-meta text-muted-foreground"
                                  aria-label={`Aposentar o secret ${s.name}`}
                                >
                                  <Archive className="h-3 w-3" />
                                </Button>
                              }
                              title={`Aposentar o secret “${s.name}”?`}
                              description="Ele fica marcado como descomissionado e sai do ciclo de rotação. O valor não é apagado."
                              confirmLabel="Aposentar"
                              variant="destructive"
                              onConfirm={() => void handleRetire(s)}
                            />
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Rotate dialog */}
      <Dialog open={!!rotateSecret} onOpenChange={(o) => !o && setRotateSecret(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Registrar rotação</DialogTitle>
            <DialogDescription>
              {rotateSecret?.name} — recalcula próxima data ({rotateSecret?.rotation_interval_days}
              d)
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Motivo</Label>
              <Select
                value={rotateReason}
                onValueChange={(v) => setRotateReason(v as RotationReason)}
              >
                <SelectTrigger aria-label="Motivo">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(ROTATION_REASON_LABELS).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="secretsrotationpage-notas">Notas</Label>
              <Textarea
                id="secretsrotationpage-notas"
                value={rotateNotes}
                onChange={(e) => setRotateNotes(e.target.value)}
                rows={3}
                placeholder="Detalhes da rotação, ticket relacionado, etc."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRotateSecret(null)}>
              Cancelar
            </Button>
            <Button onClick={handleRotate}>Registrar rotação</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const ROTATION_STATUS: Record<
  'overdue' | 'urgent' | 'soon' | 'ok' | 'retired',
  { label: string; tone: 'success' | 'warning' | 'danger' | 'secondary' }
> = {
  overdue: { label: 'Atrasado', tone: 'danger' },
  urgent: { label: '<7d', tone: 'warning' },
  soon: { label: '<30d', tone: 'warning' },
  ok: { label: 'OK', tone: 'success' },
  retired: { label: 'Descontinuado', tone: 'secondary' },
};
