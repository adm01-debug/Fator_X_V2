import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Lock, ShieldCheck, AlertTriangle, RotateCcw, Key, Ban, Loader2 } from 'lucide-react';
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

const TYPE_ICONS: Record<string, string> = {
  api_key: '🔑',
  oauth2: '🔐',
  basic_auth: '👤',
  bearer_token: '🎫',
  ssh_key: '🖥️',
  database: '🗄️',
  smtp: '📧',
  webhook_secret: '🔗',
  custom: '⚙️',
};

export function CredentialVaultPanel() {
  const [credentials, setCredentials] = useState<Awaited<ReturnType<typeof listCredentials>>>([]);
  const [stats, setStats] = useState<VaultStats | null>(null);
  const [loading, setLoading] = useState(true);

  // `credential_vault` so aceita escrita de administrador (vault_caller_*).
  const { isAdmin } = useRBAC();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [rascunho, setRascunho] = useState<RascunhoCredencial | null>(null);

  const recarregar = useCallback(async () => {
    try {
      const [c, s] = await Promise.all([listCredentials(), getVaultStats()]);
      setCredentials(c);
      setStats(s);
    } catch (e) {
      toast.error('Erro ao carregar o vault', {
        description: e instanceof Error ? e.message : String(e),
      });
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
  const revogar = async (c: Omit<CredentialEntry, 'encrypted_data'>) => {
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

  const rotacionar = async (c: Omit<CredentialEntry, 'encrypted_data'>) => {
    const plaintext = window.prompt(`Nova credencial para "${c.name}" (JSON com os campos)`);
    if (!plaintext) return;
    let dados: Record<string, unknown>;
    try {
      dados = JSON.parse(plaintext) as Record<string, unknown>;
    } catch {
      toast.error('JSON invalido');
      return;
    }
    setOcupado(c.id);
    try {
      await rotateCredential(c.id, dados as Record<string, string>);
      toast.success('Credencial rotacionada', { description: c.name });
      await recarregar();
    } catch (e) {
      toast.error('Falha ao rotacionar', {
        description: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setOcupado(null);
    }
  };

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
              <p className="text-xl font-bold" style={{ color: s.color }}>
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
                  <span>{TYPE_ICONS[tpl.type] ?? '🔑'}</span>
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
          {credentials.map((c) => (
            <Card key={c.id} className="bg-card border-border">
              <CardContent className="p-3 flex items-center gap-3">
                <span className="text-title-sm">{TYPE_ICONS[c.credential_type] ?? '🔑'}</span>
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
                  onClick={() => void rotacionar(c)}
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
    </div>
  );
}
