/**
 * Migracao do CRM legado — status da origem e botão de importação para o CRM nativo.
 *
 * O Bitrix24 deixou de ser o CRM: o próprio app (`/crm`, `crm_deals`,
 * `crm_contacts`, `crm_companies`) é a fonte de verdade e os eventos nascem na
 * `crm-event-dispatch`. Esta edge `bitrix24-oauth` e o `bitrix24-api` foram
 * aposentados; o que resta é a migração, via `crm-bitrix-sync`.
 */
import { useState, useEffect } from 'react';
import { syncFromBitrix24, syncFromBitrix24Probe } from '@/services/crmService';
import { getAuthSession } from '@/services/securityService';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Unlink, ExternalLink, RefreshCw, ShieldCheck, Building2, Download } from 'lucide-react';
import { toast } from 'sonner';

export function MigracaoCrmLegado() {
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [domain, setDomain] = useState<string | null>(null);

  useEffect(() => {
    checkStatus();
  }, []);

  async function checkStatus() {
    try {
      const session = await getAuthSession();
      if (!session) return;
      const data = await syncFromBitrix24Probe();
      setConnected(!!data.connected);
      setDomain(data.domain ?? null);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }

  async function handleTest() {
    setTesting(true);
    try {
      const data = await syncFromBitrix24Probe();
      if (data.connected) {
        toast.success(`Conexão OK${data.domain ? `: ${data.domain}` : ''}`);
      } else {
        throw new Error('Bitrix24 não conectado');
      }
    } catch (err: unknown) {
      toast.error('Falha no teste: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setTesting(false);
    }
  }

  // Carga inicial e reconciliacao do CRM nativo a partir do Bitrix24.
  // `syncFromBitrix24` existia em `crmService` sem nenhum chamador: a edge
  // `crm-bitrix-sync` so era exercitada por teste. Sem este botao, a unica
  // forma de trazer o historico do Bitrix era chama-la a mao — e aposentar o
  // Bitrix sem migrar os dados perderia o CRM inteiro.
  async function handleMigrate() {
    setMigrating(true);
    try {
      const summary = await syncFromBitrix24();
      const total = Object.values(summary).reduce(
        (acc, s) => ({
          inserted: acc.inserted + (s?.inserted ?? 0),
          updated: acc.updated + (s?.updated ?? 0),
          failed: acc.failed + (s?.failed ?? 0),
        }),
        { inserted: 0, updated: 0, failed: 0 },
      );
      if (total.failed > 0) {
        toast.warning(
          `Migracao concluida com falhas: ${total.inserted} novos, ${total.updated} atualizados, ${total.failed} com erro`,
        );
      } else {
        toast.success(`Migracao concluida: ${total.inserted} novos, ${total.updated} atualizados`);
      }
    } catch (err: unknown) {
      toast.error('Falha na migracao: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setMigrating(false);
    }
  }

  // A edge `bitrix24-oauth` foi aposentada (o CRM nativo e a fonte de
  // verdade). O token que `crm-bitrix-sync` usa continua em workspace_secrets,
  // entao a reconexao agora e feita pela propria tela de segredos do workspace.
  function handleConnect() {
    toast.info('A importacao do CRM legado e feita aqui. O CRM do sistema esta em /crm.');
  }

  if (loading) return <div className="animate-pulse bg-secondary/30 rounded-xl h-24" />;

  return (
    <div className="nexus-card">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center text-xl shadow-nexus-inner border border-primary/5">
            <Building2 className="w-6 h-6 text-primary" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-body-sm font-bold text-foreground">CRM legado</span>
              <Badge
                variant={connected ? 'default' : 'outline'}
                className={`text-caption uppercase tracking-widest font-bold ${connected ? 'bg-nexus-emerald/20 text-nexus-emerald border-nexus-emerald/30' : ''}`}
              >
                {connected ? '● Active' : 'Disconnected'}
              </Badge>
            </div>
            {domain && <span className="text-meta font-mono text-muted-foreground">{domain}</span>}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {connected && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleTest}
              disabled={testing}
              className="h-8 rounded-xl border-border/40 text-meta font-bold uppercase tracking-wider"
            >
              {testing ? (
                <RefreshCw className="w-3 h-3 mr-1.5 animate-spin" />
              ) : (
                <ShieldCheck className="w-3 h-3 mr-1.5 text-nexus-emerald" />
              )}
              Testar API
            </Button>
          )}
          {connected && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleMigrate}
              disabled={migrating}
              className="h-8 rounded-xl border-border/40 text-meta font-bold uppercase tracking-wider"
            >
              {migrating ? (
                <RefreshCw className="w-3 h-3 mr-1.5 animate-spin" />
              ) : (
                <Download className="w-3 h-3 mr-1.5 text-primary" />
              )}
              Importar dados
            </Button>
          )}
          <Button
            onClick={connected ? undefined : handleConnect}
            variant={connected ? 'ghost' : 'default'}
            size="sm"
            className={`h-8 rounded-xl text-meta font-bold uppercase tracking-wider ${connected ? 'text-muted-foreground hover:text-destructive hover:bg-destructive/5' : 'nexus-gradient-bg text-primary-foreground'}`}
          >
            {connected ? (
              <>
                <Unlink className="w-3 h-3 mr-1.5" /> Origem inativa
              </>
            ) : (
              <>
                <ExternalLink className="w-3 h-3 mr-1.5" /> Como importar
              </>
            )}
          </Button>
        </div>
      </div>

      {connected && (
        <div className="pt-3 border-t border-border/20 grid grid-cols-2 gap-4">
          <div className="flex flex-col">
            <span className="text-caption text-muted-foreground uppercase font-bold tracking-widest">
              Protocol
            </span>
            <span className="text-meta font-bold text-foreground">OAuth 2.0 (REST)</span>
          </div>
          <div className="flex flex-col">
            <span className="text-caption text-muted-foreground uppercase font-bold tracking-widest">
              Scope
            </span>
            <span className="text-meta font-bold text-foreground">CRM, User, Entity</span>
          </div>
        </div>
      )}
    </div>
  );
}
