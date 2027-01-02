import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
  Lock,
  ShieldCheck,
  AlertTriangle,
  RotateCcw,
  Key,
  Ban,
  Loader2,
  Database,
  KeyRound,
  Mail,
  Settings2,
  Terminal,
  Ticket,
  UserCheck,
  Webhook,
  type LucideIcon,
} from 'lucide-react';
import {
  listCredentials,
  getVaultStats,
  createCredential,
  rotateCredential,
  revokeCredential,
  CREDENTIAL_TEMPLATES,
  type VaultStats,
  type CredentialEntry,
} from '@/services/credentialVaultService';
import type { CredentialStatus } from '@/services/types/credentialVaultTypes';
import { useRBAC } from '@/hooks/useRBAC';
import {
  rascunhoVazio,
  validarRascunho,
  paraCriacao,
  camposDoTemplate,
  podeRotacionar,
  podeRevogar,
  type RascunhoCredencial,
} from '@/lib/vault/formularioCredencial';
import { toast } from 'sonner';

const TYPE_ICONS: Record<string, LucideIcon> = {
  api_key: KeyRound,
  oauth2: ShieldCheck,
  basic_auth: UserCheck,
  bearer_token: Ticket,
  ssh_key: Terminal,
  database: Database,
  smtp: Mail,
  webhook_secret: Webhook,
  custom: Settings2,
};

type Credencial = Omit<CredentialEntry, 'encrypted_data'>;

const STATUS_FILTRO: Array<{ valor: 'todos' | CredentialStatus; rotulo: string }> = [
  { valor: 'todos', rotulo: 'Todos os status' },
  { valor: 'active', rotulo: 'Ativas' },
  { valor: 'expired', rotulo: 'Expiradas' },
  { valor: 'rotating', rotulo: 'Em rotação' },
  { valor: 'revoked', rotulo: 'Revogadas' },
];

/** Campos do template da credencial (por serviço e, na falta, por tipo). */
function camposDaCredencial(c: Credencial): string[] {
  const templates = Object.values(CREDENTIAL_TEMPLATES);
  const tpl =
    templates.find((x) => x.service === c.service_name) ??
    templates.find((x) => x.type === c.credential_type);
  return tpl?.fields ?? ['api_key'];
}

export function CredentialVaultPanel() {
  const [credentials, setCredentials] = useState<Awaited<ReturnType<typeof listCredentials>>>([]);
  const [stats, setStats] = useState<VaultStats | null>(null);
  const [loading, setLoading] = useState(true);

  // `credential_vault` so aceita escrita de administrador (vault_caller_*).
  const { isAdmin } = useRBAC();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [rascunho, setRascunho] = useState<RascunhoCredencial | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [statusFiltro, setStatusFiltro] = useState<'todos' | CredentialStatus>('todos');
  const [rotacionando, setRotacionando] = useState<Credencial | null>(null);
  const [novosValores, setNovosValores] = useState<Record<string, string>>({});

  const recarregar = useCallback(async () => {
    setErro(null);
    try {
      const [c, s] = await Promise.all([listCredentials(), getVaultStats()]);
      setCredentials(c);
      setStats(s);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  const salvar = async () => {
    if (!rascunho) return;
    const erros = validarRascunho(rascunho);
    if (erros.length > 0) {
      toast.error('Revise o formulario', { description: erros.join(' ') });
      return;
    }
    setOcupado(String(rascunho.name));
    try {
      await createCredential(paraCriacao(rascunho));
      toast.success('Credencial armazenada');
      setRascunho(null);
      await recarregar();
    } catch (e) {
      toast.error('Falha ao armazenar credencial', {
        description: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setOcupado(null);
    }
  };

  // `listCredentials` omite o ciphertext de proposito: as acoes so precisam de id/status.
  const revogar = async (c: Credencial) => {
    if (!window.confirm(`Revogar "${c.name}"? Os agentes deixam de usá-la imediatamente.`)) return;
    setOcupado(c.id);
    try {
      await revokeCredential(c.id);
      toast.success('Credencial revogada', { description: c.name });
      await recarregar();
    } catch (e) {
      toast.error('Falha ao revogar', {
        description: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setOcupado(null);
    }
  };

  const abrirRotacao = (c: Credencial) => {
    setNovosValores(Object.fromEntries(camposDaCredencial(c).map((f) => [f, ''])));
    setRotacionando(c);
  };

  const confirmarRotacao = async () => {
    const c = rotacionando;
    if (!c) return;
    const dados = Object.fromEntries(
      Object.entries(novosValores)
        .map(([k, v]) => [k, v.trim()])
        .filter(([, v]) => v),
    );
    if (Object.keys(dados).length === 0) {
      toast.error('Preencha ao menos um campo com o novo valor');
      return;
    }
    setOcupado(c.id);
    try {
      await rotateCredential(c.id, dados);
      toast.success('Credencial rotacionada', { description: c.name });
      setRotacionando(null);
      setNovosValores({});
      await recarregar();
    } catch (e) {
      toast.error('Falha ao rotacionar', {
        description: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setOcupado(null);
    }
  };

  const visiveis =
    statusFiltro === 'todos' ? credentials : credentials.filter((c) => c.status === statusFiltro);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
        {[
          {
            label: 'Total',
            value: stats?.total_credentials ?? 0,
            icon: Key,
            color: 'hsl(var(--nexus-purple))',
          },
          {
            label: 'Ativas',
            value: stats?.active ?? 0,
            icon: ShieldCheck,
            color: 'hsl(var(--nexus-emerald))',
          },
          {
            label: 'Expiradas',
            value: stats?.expired ?? 0,
            icon: AlertTriangle,
            color: 'hsl(var(--nexus-red))',
          },
          {
            label: 'Expirando',
            value: stats?.expiring_soon ?? 0,
            icon: AlertTriangle,
            color: 'hsl(var(--nexus-yellow))',
          },
          {
            label: 'Rotação Pendente',
            value: stats?.rotation_due ?? 0,
            icon: RotateCcw,
            color: 'hsl(var(--nexus-orange))',
          },
        ].map((s, i) => (
          <Card key={i} className="bg-card border-border">
            <CardContent className="p-3 text-center">
              <s.icon size={18} className="mx-auto mb-1" style={{ color: s.color }} />
              <p className="text-title font-bold" style={{ color: s.color }}>
                {s.value}
              </p>
              <p className="text-meta text-muted-foreground">{s.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="bg-card border-border">
        <CardContent className="p-4">
          <p className="text-body-sm text-muted-foreground mb-3">Templates de Credencial</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            {Object.entries(CREDENTIAL_TEMPLATES).map(([key, tpl]) => (
              <button
                key={key}
                type="button"
                disabled={!isAdmin}
                onClick={() => setRascunho(rascunhoVazio(tpl))}
                title={isAdmin ? `Nova credencial: ${tpl.label}` : 'Apenas administradores'}
                className="text-left p-3 rounded-lg bg-background border border-border hover:border-nexus-purple/50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <div className="flex items-center gap-2 mb-1">
                  <span>
                    {(() => {
                      const I = TYPE_ICONS[tpl.type];
                      return I ? (
                        <I className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                      ) : null;
                    })()}
                  </span>
                  <p className="font-medium text-body-sm">{tpl.label}</p>
                </div>
                <p className="text-meta text-muted-foreground">{tpl.fields.join(', ')}</p>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {rascunho && (
        <Card className="bg-card border-nexus-purple/40">
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-body-sm font-medium">Nova credencial</p>
              <Button variant="ghost" size="sm" onClick={() => setRascunho(null)}>
                Cancelar
              </Button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="cv-name">Nome</Label>
                <Input
                  id="cv-name"
                  value={rascunho.name}
                  onChange={(e) => setRascunho({ ...rascunho, name: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cv-service">Servico</Label>
                <Input
                  id="cv-service"
                  value={rascunho.service_name}
                  onChange={(e) => setRascunho({ ...rascunho, service_name: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cv-rotation">Rotacao (dias)</Label>
                <Input
                  id="cv-rotation"
                  inputMode="numeric"
                  value={rascunho.rotation_interval_days}
                  onChange={(e) =>
                    setRascunho({ ...rascunho, rotation_interval_days: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cv-expires">Expira em</Label>
                <Input
                  id="cv-expires"
                  type="date"
                  value={rascunho.expires_at}
                  onChange={(e) => setRascunho({ ...rascunho, expires_at: e.target.value })}
                />
              </div>
            </div>
            {camposDoTemplate(Object.keys(rascunho.values)).map((c) => (
              <div key={c.chave} className="space-y-1">
                <Label htmlFor={`cv-${c.chave}`} className="capitalize">
                  {c.rotulo}
                </Label>
                <Input
                  id={`cv-${c.chave}`}
                  type={c.secreto ? 'password' : 'text'}
                  autoComplete="off"
                  value={rascunho.values[c.chave] ?? ''}
                  onChange={(e) =>
                    setRascunho({
                      ...rascunho,
                      values: { ...rascunho.values, [c.chave]: e.target.value },
                    })
                  }
                />
              </div>
            ))}
            <Button onClick={() => void salvar()} disabled={!isAdmin} className="gap-2">
              {ocupado ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Lock className="h-4 w-4" />
              )}
              Armazenar no cofre
            </Button>
          </CardContent>
        </Card>
      )}

      {loading ? (
        <div className="text-center py-12 text-muted-foreground">Carregando vault...</div>
      ) : erro ? (
        <Card className="bg-card border-destructive/40" role="alert">
          <CardContent className="py-12 text-center">
            <AlertTriangle size={48} className="mx-auto mb-4 text-destructive" />
            <p>Não foi possível carregar o cofre.</p>
            <p className="text-body-sm mt-1 text-muted-foreground">{erro}</p>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => void recarregar()}>
              Tentar de novo
            </Button>
          </CardContent>
        </Card>
      ) : credentials.length === 0 ? (
        <Card className="bg-card border-border">
          <CardContent className="py-12 text-center text-muted-foreground">
            <Lock size={48} className="mx-auto mb-4 opacity-30" />
            <p>Nenhuma credencial armazenada.</p>
            <p className="text-body-sm mt-1">
              Use os templates acima para adicionar credenciais com segurança.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          <Select
            value={statusFiltro}
            onValueChange={(v) => setStatusFiltro(v as typeof statusFiltro)}
          >
            <SelectTrigger className="w-full sm:w-52" aria-label="Filtrar por status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_FILTRO.map((s) => (
                <SelectItem key={s.valor} value={s.valor}>
                  {s.rotulo}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {visiveis.length === 0 && (
            <p className="py-6 text-center text-body-sm text-muted-foreground">
              Nenhuma credencial com esse status.
            </p>
          )}
          {visiveis.map((c) => (
            <Card key={c.id} className="bg-card border-border">
              <CardContent className="p-3 flex items-center gap-3">
                <span className="text-title-sm">
                  {(() => {
                    const I = TYPE_ICONS[c.credential_type];
                    return I ? (
                      <I className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    ) : null;
                  })()}
                </span>
                <div className="flex-1">
                  <p className="text-body-sm font-medium">{c.name}</p>
                  <p className="text-meta text-muted-foreground">
                    {c.service_name} • {c.access_count} acessos
                  </p>
                </div>
                <Badge
                  className={
                    c.status === 'active'
                      ? 'bg-nexus-emerald/20 text-nexus-emerald'
                      : c.status === 'expired'
                        ? 'bg-destructive/20 text-destructive'
                        : 'bg-nexus-amber/20 text-nexus-amber'
                  }
                >
                  {c.status}
                </Badge>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Rotacionar ${c.name}`}
                  title="Rotacionar"
                  disabled={ocupado === c.id || !isAdmin || !podeRotacionar(c.status)}
                  onClick={() => abrirRotacao(c)}
                >
                  <RotateCcw className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Revogar ${c.name}`}
                  title="Revogar"
                  disabled={ocupado === c.id || !isAdmin || !podeRevogar(c.status)}
                  onClick={() => void revogar(c)}
                >
                  <Ban className="h-4 w-4 text-destructive" />
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog
        open={!!rotacionando}
        onOpenChange={(aberto) => {
          if (aberto) return;
          setRotacionando(null);
          setNovosValores({});
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Rotacionar "{rotacionando?.name}"</DialogTitle>
            <DialogDescription>
              A credencial inteira é substituída: preencha todos os campos que ela usa. Campo vazio
              deixa de existir. A troca fica na auditoria.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {camposDoTemplate(Object.keys(novosValores)).map((campo) => (
              <div key={campo.chave} className="space-y-1">
                <Label htmlFor={`rot-${campo.chave}`} className="capitalize">
                  {campo.rotulo}
                </Label>
                <Input
                  id={`rot-${campo.chave}`}
                  type={campo.secreto ? 'password' : 'text'}
                  autoComplete="off"
                  value={novosValores[campo.chave] ?? ''}
                  onChange={(e) =>
                    setNovosValores({ ...novosValores, [campo.chave]: e.target.value })
                  }
                />
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRotacionando(null)}>
              Cancelar
            </Button>
            <Button
              onClick={() => void confirmarRotacao()}
              disabled={!isAdmin || ocupado === rotacionando?.id}
            >
              Rotacionar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
