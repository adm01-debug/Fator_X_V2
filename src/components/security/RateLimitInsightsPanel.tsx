/**
 * RateLimitInsightsPanel — o que de fato aconteceu na borda, não só como ela
 * está configurada.
 *
 * `RateLimitingPanel` já mostrava a configuração dos limites. Faltava o
 * registro: IP bloqueado, tentativa de login falha, estouro por endpoint e o
 * volume de contadores vivos (que denuncia limpeza parada). As cinco tabelas
 * existiam no schema sem nenhuma tela (medido em 17/12/2026).
 */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Ban, Gauge, KeyRound, Loader2, RefreshCw, Settings2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { EstadoObjetoBanco } from '@/components/shared/EstadoObjetoBanco';
import { useWorkspaceId } from '@/hooks/use-data';
import {
  contarContadoresRateLimit,
  formatarJanela,
  listarBloqueiosIp,
  listarConfigSeguranca,
  listarEstourosLimite,
  listarTentativasLogin,
} from '@/services/rateLimitInsightsService';
import { cn } from '@/lib/utils';

function quando(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('pt-BR');
}

function Cabecalho({
  icone,
  titulo,
  contagem,
  alerta,
  filtro,
  aoRecarregar,
  recarregando,
  rotuloBotao,
}: {
  icone: React.ReactNode;
  titulo: string;
  contagem?: number;
  alerta?: boolean;
  filtro?: React.ReactNode;
  aoRecarregar: () => void;
  recarregando: boolean;
  rotuloBotao: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
      <h3 className="text-body-sm font-heading font-semibold text-foreground flex items-center gap-2">
        {icone} {titulo}
        {contagem !== undefined && contagem > 0 && (
          <Badge variant={alerta ? 'destructive' : 'outline'} className="text-meta">
            {contagem}
          </Badge>
        )}
      </h3>
      <div className="flex items-center gap-3">
        {filtro}
        <Button
          variant="ghost"
          size="sm"
          onClick={aoRecarregar}
          disabled={recarregando}
          aria-label={rotuloBotao}
        >
          {recarregando ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
        </Button>
      </div>
    </div>
  );
}

function BloqueiosIp({ workspaceId }: { workspaceId: string }) {
  const [apenasBloqueados, setApenasBloqueados] = useState(true);
  const { data, isLoading, isFetching, refetch, error } = useQuery({
    queryKey: ['rl-ip', workspaceId, apenasBloqueados],
    queryFn: () => listarBloqueiosIp(workspaceId, apenasBloqueados),
    retry: false,
  });
  const linhas = data?.linhas ?? [];
  const temDado = data?.disponibilidade === 'ok' && linhas.length > 0;

  return (
    <div className="nexus-card">
      <Cabecalho
        icone={<Ban className="h-4 w-4 text-nexus-red" />}
        titulo="IPs bloqueados"
        contagem={temDado ? linhas.length : undefined}
        alerta
        recarregando={isFetching}
        aoRecarregar={() => refetch()}
        rotuloBotao="Recarregar IPs bloqueados"
        filtro={
          <div className="flex items-center gap-2">
            <Switch
              id="rl-ip-bloqueados"
              checked={apenasBloqueados}
              onCheckedChange={setApenasBloqueados}
            />
            <Label htmlFor="rl-ip-bloqueados" className="text-meta text-muted-foreground">
              só bloqueados
            </Label>
          </div>
        }
      />
      <EstadoObjetoBanco
        objeto={data?.objeto ?? 'ip_rate_limits'}
        carregando={isLoading}
        erro={error}
        disponibilidade={data?.disponibilidade}
        vazio={data?.disponibilidade === 'ok' && linhas.length === 0}
        acao="ler os bloqueios por IP"
        textoVazio={
          apenasBloqueados
            ? 'Nenhum IP bloqueado agora.'
            : 'Nenhuma tentativa registrada por IP.'
        }
      />
      {temDado && (
        <ul className="divide-y divide-border">
          {linhas.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="text-body-sm font-medium text-foreground truncate">
                  {b.ip_address ?? 'IP não registrado'}
                  {b.action ? ` · ${b.action}` : ''}
                </p>
                <p className="text-meta text-muted-foreground">
                  {b.attempt_count} tentativa{b.attempt_count === 1 ? '' : 's'} · primeira{' '}
                  {quando(b.first_attempt_at)} · última {quando(b.last_attempt_at)}
                  {b.blocked_until ? ` · liberado em ${quando(b.blocked_until)}` : ''}
                </p>
              </div>
              <Badge
                variant={b.is_blocked ? 'destructive' : 'outline'}
                className="text-meta shrink-0"
              >
                {b.is_blocked ? 'bloqueado' : 'liberado'}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TentativasLogin({ workspaceId }: { workspaceId: string }) {
  const [apenasFalhas, setApenasFalhas] = useState(true);
  const { data, isLoading, isFetching, refetch, error } = useQuery({
    queryKey: ['rl-auth', workspaceId, apenasFalhas],
    queryFn: () => listarTentativasLogin(workspaceId, apenasFalhas),
    retry: false,
  });
  const linhas = data?.linhas ?? [];
  const temDado = data?.disponibilidade === 'ok' && linhas.length > 0;

  return (
    <div className="nexus-card">
      <Cabecalho
        icone={<KeyRound className="h-4 w-4 text-nexus-amber" />}
        titulo="Tentativas de login"
        contagem={temDado ? linhas.length : undefined}
        alerta={apenasFalhas}
        recarregando={isFetching}
        aoRecarregar={() => refetch()}
        rotuloBotao="Recarregar tentativas de login"
        filtro={
          <div className="flex items-center gap-2">
            <Switch
              id="rl-auth-falhas"
              checked={apenasFalhas}
              onCheckedChange={setApenasFalhas}
            />
            <Label htmlFor="rl-auth-falhas" className="text-meta text-muted-foreground">
              só falhas
            </Label>
          </div>
        }
      />
      <EstadoObjetoBanco
        objeto={data?.objeto ?? 'auth_attempts'}
        carregando={isLoading}
        erro={error}
        disponibilidade={data?.disponibilidade}
        vazio={data?.disponibilidade === 'ok' && linhas.length === 0}
        acao="ler as tentativas de login"
        textoVazio={
          apenasFalhas ? 'Nenhuma tentativa de login falha.' : 'Nenhuma tentativa registrada.'
        }
      />
      {temDado && (
        <ul className="divide-y divide-border">
          {linhas.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="text-body-sm font-medium text-foreground truncate">{t.email}</p>
                <p className="text-meta text-muted-foreground">
                  {t.ip_address ?? 'IP não registrado'} · {quando(t.created_at)}
                  {t.requires_captcha ? ' · exigiu captcha' : ''}
                </p>
              </div>
              <Badge
                variant={t.success ? 'outline' : 'destructive'}
                className="text-meta shrink-0"
              >
                {t.success ? 'sucesso' : 'falha'}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EstourosLimite({ workspaceId }: { workspaceId: string }) {
  const [apenasBloqueados, setApenasBloqueados] = useState(true);
  const { data, isLoading, isFetching, refetch, error } = useQuery({
    queryKey: ['rl-logs', workspaceId, apenasBloqueados],
    queryFn: () => listarEstourosLimite(workspaceId, apenasBloqueados),
    retry: false,
  });
  const linhas = data?.linhas ?? [];
  const temDado = data?.disponibilidade === 'ok' && linhas.length > 0;

  return (
    <div className="nexus-card">
      <Cabecalho
        icone={<Gauge className="h-4 w-4 text-nexus-purple" />}
        titulo="Estouros de limite por endpoint"
        contagem={temDado ? linhas.length : undefined}
        alerta={apenasBloqueados}
        recarregando={isFetching}
        aoRecarregar={() => refetch()}
        rotuloBotao="Recarregar estouros de limite"
        filtro={
          <div className="flex items-center gap-2">
            <Switch
              id="rl-logs-bloqueados"
              checked={apenasBloqueados}
              onCheckedChange={setApenasBloqueados}
            />
            <Label htmlFor="rl-logs-bloqueados" className="text-meta text-muted-foreground">
              só bloqueados
            </Label>
          </div>
        }
      />
      <EstadoObjetoBanco
        objeto={data?.objeto ?? 'rate_limit_logs'}
        carregando={isLoading}
        erro={error}
        disponibilidade={data?.disponibilidade}
        vazio={data?.disponibilidade === 'ok' && linhas.length === 0}
        acao="ler os estouros de limite"
        textoVazio={
          apenasBloqueados
            ? 'Nenhuma requisição bloqueada por limite.'
            : 'Nenhum registro de limite aplicado.'
        }
      />
      {temDado && (
        <ul className="divide-y divide-border">
          {linhas.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="text-body-sm font-medium text-foreground truncate">
                  {e.endpoint} · {e.limit_name}
                </p>
                <p className="text-meta text-muted-foreground">
                  {e.request_count ?? 0}/{e.max_requests} em {formatarJanela(e.window_ms)} ·{' '}
                  {e.identifier} · {quando(e.created_at)}
                </p>
              </div>
              <Badge
                variant={e.was_blocked ? 'destructive' : 'outline'}
                className="text-meta shrink-0"
              >
                {e.was_blocked ? 'bloqueado' : 'dentro do limite'}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ConfigEContadores() {
  const config = useQuery({
    queryKey: ['rl-config'],
    queryFn: listarConfigSeguranca,
    retry: false,
  });
  const contadores = useQuery({
    queryKey: ['rl-entries'],
    queryFn: contarContadoresRateLimit,
    retry: false,
  });

  const linhas = config.data?.linhas ?? [];
  const temDado = config.data?.disponibilidade === 'ok' && linhas.length > 0;

  return (
    <div className="nexus-card">
      <Cabecalho
        icone={<Settings2 className="h-4 w-4 text-nexus-cyan" />}
        titulo="Configuração e contadores"
        contagem={temDado ? linhas.length : undefined}
        recarregando={config.isFetching || contadores.isFetching}
        aoRecarregar={() => {
          void config.refetch();
          void contadores.refetch();
        }}
        rotuloBotao="Recarregar configuração de segurança"
      />

      <p className={cn('text-meta text-muted-foreground mb-2')}>
        {contadores.data?.disponibilidade === 'ok'
          ? `rate_limit_entries: ${contadores.data.total} contador(es) vivo(s). Volume alto indica cleanup_rate_limit_entries parado.`
          : contadores.data?.disponibilidade === 'ausente'
            ? 'rate_limit_entries não existe no banco apontado.'
            : contadores.data?.disponibilidade === 'sem_permissao'
              ? 'Sem permissão para contar rate_limit_entries.'
              : 'Contando os contadores vivos…'}
      </p>

      <EstadoObjetoBanco
        objeto={config.data?.objeto ?? 'security_config'}
        carregando={config.isLoading}
        erro={config.error}
        disponibilidade={config.data?.disponibilidade}
        vazio={config.data?.disponibilidade === 'ok' && linhas.length === 0}
        acao="ler a configuração de segurança"
        textoVazio="Nenhuma chave de configuração de segurança registrada."
      />

      {temDado && (
        <ul className="divide-y divide-border">
          {linhas.map((c) => (
            <li key={c.config_key} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="text-body-sm font-medium text-foreground truncate">{c.config_key}</p>
                <p className="text-meta text-muted-foreground break-all">
                  {JSON.stringify(c.config_value)}
                </p>
              </div>
              <span className="text-meta text-muted-foreground shrink-0">
                {quando(c.updated_at)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function RateLimitInsightsPanel() {
  const { data: workspaceId, isLoading } = useWorkspaceId();

  if (isLoading) {
    return (
      <div className="nexus-card flex items-center gap-2 text-body-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Resolvendo o workspace…
      </div>
    );
  }

  if (!workspaceId) {
    return (
      <div className="nexus-card">
        <p className="text-body-sm text-muted-foreground">
          Sem workspace resolvido: os registros de borda são escopados por workspace.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <BloqueiosIp workspaceId={workspaceId} />
      <TentativasLogin workspaceId={workspaceId} />
      <EstourosLimite workspaceId={workspaceId} />
      <ConfigEContadores />
    </div>
  );
}
