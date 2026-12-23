import { useState, useEffect, useCallback } from 'react';
import { useRBAC } from '@/hooks/useRBAC';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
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
  Plus,
  Trash2,
  Ban,
  Loader2,
} from 'lucide-react';
import {
  listCredentials,
  getVaultStats,
  createCredential,
  rotateCredential,
  revokeCredential,
  deleteCredential,
  CREDENTIAL_TEMPLATES,
  type VaultStats,
} from '@/services/credentialVaultService';
import type { CredentialStatus } from '@/services/types/credentialVaultTypes';
import {
  rascunhoVazio,
  camposDoTemplate,
  validarRascunho,
  paraCriacao,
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

type Item = Awaited<ReturnType<typeof listCredentials>>[number];

const STATUS_FILTRO: Array<{ valor: 'todos' | CredentialStatus; rotulo: string }> = [
  { valor: 'todos', rotulo: 'Todos os status' },
  { valor: 'active', rotulo: 'Ativas' },
  { valor: 'expired', rotulo: 'Expiradas' },
  { valor: 'rotating', rotulo: 'Em rotação' },
  { valor: 'revoked', rotulo: 'Revogadas' },
];

/** Descobre o template a partir do serviço/ tipo da credencial já existente. */
function templateDoItem(item: Item): string {
  const achado = Object.entries(CREDENTIAL_TEMPLATES).find(
    ([, t]) => t.service === item.service_name || t.type === item.credential_type,
  );
  return achado?.[0] ?? 'bitrix24';
}

export function CredentialVaultPanel() {
  // O cofre grava pela função `vault_create_credential`, que exige administrador
  // do workspace (etapa P17b). Membro comum lê o painel e não cria nada; o botão
  // fica desligado com o motivo à vista, em vez de falhar depois do formulário.
  const { isAdmin } = useRBAC();

  const [credentials, setCredentials] = useState<Item[]>([]);
  const [stats, setStats] = useState<VaultStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [statusFiltro, setStatusFiltro] = useState<'todos' | CredentialStatus>('todos');
  const [ocupado, setOcupado] = useState<string | null>(null);

  const [criando, setCriando] = useState(false);
  const [templateChave, setTemplateChave] = useState('bitrix24');
  const [rascunho, setRascunho] = useState<RascunhoCredencial>(() =>
    rascunhoVazio(CREDENTIAL_TEMPLATES.bitrix24),
  );
  const [errosForm, setErrosForm] = useState<string[]>([]);
  const [salvando, setSalvando] = useState(false);

  const [rotacionando, setRotacionando] = useState<Item | null>(null);
  const [novosValores, setNovosValores] = useState<Record<string, string>>({});

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      const [c, s] = await Promise.all([listCredentials(), getVaultStats()]);
      setCredentials(c);
      setStats(s);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar o cofre.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const abrirCriacao = (chave?: string) => {
    const k = chave ?? templateChave;
    setTemplateChave(k);
    setRascunho(rascunhoVazio(CREDENTIAL_TEMPLATES[k]));
    setErrosForm([]);
    setCriando(true);
  };

  const trocarTemplate = (k: string) => {
    setTemplateChave(k);
    setRascunho(rascunhoVazio(CREDENTIAL_TEMPLATES[k]));
  };

  const salvarCriacao = async () => {
    const erros = validarRascunho(rascunho);
    setErrosForm(erros);
    if (erros.length) return;
    setSalvando(true);
    try {
      await createCredential(paraCriacao(rascunho));
      toast.success('Credencial guardada no cofre');
      setCriando(false);
      await carregar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Falha ao guardar a credencial');
    } finally {
      setSalvando(false);
    }
  };

  const abrirRotacao = (item: Item) => {
    const campos = camposDoTemplate(CREDENTIAL_TEMPLATES[templateDoItem(item)]?.fields ?? []);
    const valores: Record<string, string> = {};
    for (const c of campos) valores[c.chave] = '';
    setNovosValores(Object.keys(valores).length ? valores : { api_key: '' });
    setRotacionando(item);
  };

  const confirmarRotacao = async () => {
    if (!rotacionando) return;
    const dados: Record<string, string> = {};
    for (const [k, v] of Object.entries(novosValores)) {
      if (v.trim()) dados[k] = v.trim();
    }
    if (Object.keys(dados).length === 0) {
      toast.error('Preencha ao menos um campo com o novo valor');
      return;
    }
    setOcupado(rotacionando.id);
    try {
      await rotateCredential(rotacionando.id, dados);
      toast.success('Credencial rotacionada');
      setRotacionando(null);
      await carregar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Falha ao rotacionar');
    } finally {
      setOcupado(null);
    }
  };

  const revogar = async (item: Item) => {
    if (!window.confirm(`Revogar "${item.name}"? Os agentes deixam de usá-la imediatamente.`))
      return;
    setOcupado(item.id);
    try {
      await revokeCredential(item.id);
      toast.success('Credencial revogada');
      await carregar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Falha ao revogar');
    } finally {
      setOcupado(null);
    }
  };

  const excluir = async (item: Item) => {
    if (!window.confirm(`Excluir "${item.name}" do cofre? Isso não tem volta.`)) return;
    setOcupado(item.id);
    try {
      await deleteCredential(item.id);
      toast.success('Credencial excluída');
      await carregar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Falha ao excluir');
    } finally {
      setOcupado(null);
    }
  };

  const visiveis =
    statusFiltro === 'todos' ? credentials : credentials.filter((c) => c.status === statusFiltro);

  const camposNovos = camposDoTemplate(
    CREDENTIAL_TEMPLATES[rotacionando ? templateDoItem(rotacionando) : templateChave]?.fields ?? [
      'api_key',
    ],
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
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
        ].map((s) => (
          <Card key={s.label} className="bg-card border-border">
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
          <div className="flex items-center justify-between mb-3">
            <p className="text-body-sm text-muted-foreground">Templates de Credencial</p>
            <Button
              size="sm"
              onClick={() => abrirCriacao()}
              disabled={!isAdmin}
              title={isAdmin ? undefined : 'Só administrador do workspace cria credencial'}
            >
              <Plus size={14} className="mr-1" /> Nova credencial
            </Button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {Object.entries(CREDENTIAL_TEMPLATES).map(([key, tpl]) => (
              <button
                key={key}
                type="button"
                onClick={() => abrirCriacao(key)}
                disabled={!isAdmin}
                className="text-left p-3 rounded-lg bg-background border border-border hover:border-nexus-purple/50"
                aria-label={`Criar credencial a partir do template ${tpl.label}`}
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

      <div className="flex items-center gap-2">
        <Select
          value={statusFiltro}
          onValueChange={(v) => setStatusFiltro(v as 'todos' | CredentialStatus)}
        >
          <SelectTrigger className="w-48" aria-label="Filtrar por status">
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
        <span className="text-meta text-muted-foreground">
          {visiveis.length} de {credentials.length}
        </span>
      </div>

      {loading ? (
        <div className="text-center py-12 text-muted-foreground">Carregando vault...</div>
      ) : erro ? (
        <Card className="bg-card border-border">
          <CardContent className="py-12 text-center space-y-3">
            <p role="alert" className="text-destructive">
              {erro}
            </p>
            <Button variant="outline" onClick={carregar}>
              Tentar de novo
            </Button>
          </CardContent>
        </Card>
      ) : visiveis.length === 0 ? (
        <Card className="bg-card border-border">
          <CardContent className="py-12 text-center text-muted-foreground">
            <Lock size={48} className="mx-auto mb-4 opacity-30" />
            <p>Nenhuma credencial {statusFiltro === 'todos' ? 'armazenada' : 'com esse status'}.</p>
            <p className="text-body-sm mt-1">
              Use os templates acima ou "Nova credencial" para adicionar com segurança.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {visiveis.map((c) => (
            <Card key={c.id} className="bg-card border-border">
              <CardContent className="p-3 flex items-center gap-3">
                <span className="text-title-sm">{TYPE_ICONS[c.credential_type] ?? '🔑'}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-body-sm font-medium truncate">{c.name}</p>
                  <p className="text-meta text-muted-foreground">
                    {c.service_name} • {c.access_count} acessos
                    {c.next_rotation_at
                      ? ` • próxima rotação ${new Date(c.next_rotation_at).toLocaleDateString('pt-BR')}`
                      : ''}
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
                {podeRotacionar(c.status) && (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Rotacionar ${c.name}`}
                    disabled={ocupado === c.id}
                    onClick={() => abrirRotacao(c)}
                  >
                    {ocupado === c.id ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <RotateCcw size={14} />
                    )}
                  </Button>
                )}
                {podeRevogar(c.status) && (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Revogar ${c.name}`}
                    disabled={ocupado === c.id}
                    onClick={() => revogar(c)}
                  >
                    <Ban size={14} />
                  </Button>
                )}
                <Button
                  size="icon"
                  variant="ghost"
                  className="text-destructive"
                  aria-label={`Excluir ${c.name}`}
                  disabled={ocupado === c.id || !isAdmin}
                  title={isAdmin ? undefined : 'Só administrador do workspace exclui credencial'}
                  onClick={() => excluir(c)}
                >
                  <Trash2 size={14} />
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={criando} onOpenChange={setCriando}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Nova credencial</DialogTitle>
            <DialogDescription>
              O valor é cifrado no servidor; a tela nunca guarda o segredo em claro.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div>
              <Label htmlFor="vault-template">Template</Label>
              <Select value={templateChave} onValueChange={trocarTemplate}>
                <SelectTrigger id="vault-template">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(CREDENTIAL_TEMPLATES).map(([k, t]) => (
                    <SelectItem key={k} value={k}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label htmlFor="vault-name">Nome</Label>
              <Input
                id="vault-name"
                value={rascunho.name}
                onChange={(e) => setRascunho({ ...rascunho, name: e.target.value })}
              />
            </div>

            <div>
              <Label htmlFor="vault-service">Serviço</Label>
              <Input
                id="vault-service"
                value={rascunho.service_name}
                onChange={(e) => setRascunho({ ...rascunho, service_name: e.target.value })}
              />
            </div>

            <div>
              <Label htmlFor="vault-desc">Descrição</Label>
              <Textarea
                id="vault-desc"
                rows={2}
                value={rascunho.description}
                onChange={(e) => setRascunho({ ...rascunho, description: e.target.value })}
              />
            </div>

            {camposDoTemplate(CREDENTIAL_TEMPLATES[templateChave].fields).map((campo) => (
              <div key={campo.chave}>
                <Label htmlFor={`vault-f-${campo.chave}`} className="capitalize">
                  {campo.rotulo}
                </Label>
                <Input
                  id={`vault-f-${campo.chave}`}
                  type={campo.secreto ? 'password' : 'text'}
                  autoComplete="off"
                  value={rascunho.values[campo.chave] ?? ''}
                  onChange={(e) =>
                    setRascunho({
                      ...rascunho,
                      values: { ...rascunho.values, [campo.chave]: e.target.value },
                    })
                  }
                />
              </div>
            ))}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="vault-rotation">Rotacionar a cada (dias)</Label>
                <Input
                  id="vault-rotation"
                  type="number"
                  min={1}
                  value={rascunho.rotation_interval_days}
                  onChange={(e) =>
                    setRascunho({ ...rascunho, rotation_interval_days: e.target.value })
                  }
                />
              </div>
              <div>
                <Label htmlFor="vault-expira">Expira em</Label>
                <Input
                  id="vault-expira"
                  type="date"
                  value={rascunho.expires_at}
                  onChange={(e) => setRascunho({ ...rascunho, expires_at: e.target.value })}
                />
              </div>
            </div>

            {errosForm.length > 0 && (
              <ul role="alert" className="text-body-sm text-destructive list-disc pl-5">
                {errosForm.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCriando(false)}>
              Cancelar
            </Button>
            <Button onClick={salvarCriacao} disabled={salvando}>
              {salvando && <Loader2 size={14} className="mr-1 animate-spin" />}
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!rotacionando} onOpenChange={(o) => !o && setRotacionando(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Rotacionar "{rotacionando?.name}"</DialogTitle>
            <DialogDescription>
              Preencha só o que mudou. O valor antigo é substituído e o histórico fica na auditoria.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {camposNovos.map((campo) => (
              <div key={campo.chave}>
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
            <Button onClick={confirmarRotacao} disabled={ocupado === rotacionando?.id}>
              Rotacionar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
