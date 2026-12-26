/**
 * TwoFactorSetup — UI for enabling/disabling TOTP 2FA.
 * Shows QR code, accepts verification token, displays backup codes once.
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { use2FA } from '@/hooks/use2FA';
import { ShieldCheck, ShieldOff, Loader2, Copy, Check } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { AlertTriangle } from 'lucide-react';

const QRCodeSVG = lazy(() => import('qrcode.react').then((m) => ({ default: m.QRCodeSVG })));

export interface TwoFactorSetupProps {
  /** Chamado quando o segundo fator termina de ser ativado. */
  onEnabled?: () => void;
}

export function TwoFactorSetup({ onEnabled }: TwoFactorSetupProps = {}) {
  const { enabled, loading, error, generateSecret, enable, disable } = use2FA();
  const [enforcement, setEnforcement] = useState<{
    isAdmin: boolean;
    deadline: string;
    daysLeft: number;
    blocked: boolean;
  } | null>(null);

  useEffect(() => {
    let active = true;
    supabase.rpc('get_mfa_enforcement_status').then(({ data, error }) => {
      if (!active || error) return;
      const row = data?.[0];
      if (!row) return;
      setEnforcement({
        isAdmin: Boolean(row.is_admin),
        deadline: String(row.deadline ?? ''),
        daysLeft: Number(row.days_left ?? 0),
        blocked: Boolean(row.blocked),
      });
    });
    return () => {
      active = false;
    };
  }, []);

  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);

  async function startSetup() {
    setBusy(true);
    try {
      setSetup(await generateSecret());
      setToken('');
      setBackupCodes(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Falha ao preparar o 2FA');
    } finally {
      setBusy(false);
    }
  }

  async function confirmSetup() {
    if (!setup) return;
    setBusy(true);
    try {
      const codes = await enable(setup.secret, token);
      setBackupCodes(codes);
      setSetup(null);
      setToken('');
      toast.success('2FA ativado com sucesso!');
      // O bloqueio obrigatório desmonta esta tela: com códigos na mão, só depois de a pessoa
      // confirmar que os guardou. Eles aparecem uma vez e são a única saída sem o aparelho.
      if (codes.length === 0) onEnabled?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Falha ao ativar 2FA');
    } finally {
      setBusy(false);
    }
  }

  async function handleDisable() {
    setBusy(true);
    try {
      await disable();
      toast.success('2FA desativado');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Falha');
    } finally {
      setBusy(false);
    }
  }

  if (loading)
    return (
      <Card className="p-6 flex justify-center">
        <Loader2 className="w-5 h-5 animate-spin text-primary" />
      </Card>
    );

  return (
    <Card className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {enabled ? (
            <ShieldCheck className="w-5 h-5 text-nexus-emerald" />
          ) : (
            <ShieldOff className="w-5 h-5 text-muted-foreground" />
          )}
          <h3 className="text-body-sm font-bold text-foreground">
            Autenticação de Dois Fatores (2FA)
          </h3>
          <Badge
            variant="outline"
            className={`text-meta ${enabled ? 'border-nexus-emerald text-nexus-emerald' : ''}`}
          >
            {enabled ? 'Ativo' : 'Inativo'}
          </Badge>
        </div>
      </div>

      {enforcement?.isAdmin && !enabled && (
        <div className="bg-nexus-amber/10 border border-nexus-amber/30 rounded-lg p-3 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-nexus-amber mt-0.5 shrink-0" />
          <p className="text-meta text-nexus-amber">
            Conta de administrador: o segundo fator passa a ser obrigatório em{' '}
            {enforcement.deadline} ({enforcement.daysLeft} dia(s)). Ative agora para não perder o
            acesso.
          </p>
        </div>
      )}

      <p className="text-meta text-muted-foreground">
        Use um app autenticador (Google Authenticator, Authy, 1Password) para gerar códigos de 6
        dígitos a cada login.
      </p>

      {backupCodes && (
        <div className="bg-nexus-amber/10 border border-nexus-amber/30 rounded-lg p-3 space-y-2">
          <p className="text-meta font-bold text-nexus-amber">
            ⚠️ Códigos de backup — copie e guarde em local seguro:
          </p>
          <div className="grid grid-cols-2 gap-1.5 font-mono text-meta">
            {backupCodes.map((c) => (
              <code key={c} className="bg-secondary px-2 py-1 rounded">
                {c}
              </code>
            ))}
          </div>
          <Button
            size="sm"
            variant="ghost"
            className="h-8 text-meta gap-1"
            onClick={() => {
              navigator.clipboard.writeText(backupCodes.join('\n'));
              toast.success('Copiados!');
            }}
          >
            <Copy className="w-3 h-3" /> Copiar todos
          </Button>
        </div>
      )}

      {error && (
        <p className="text-meta text-destructive flex items-center gap-1">
          <AlertTriangle className="w-3 h-3" />
          {error} Não é possível ativar ou desativar o 2FA sem confirmar o estado atual.
        </p>
      )}

      {!enabled && !setup && (
        <Button
          onClick={startSetup}
          size="sm"
          variant="outline"
          className="gap-2 text-primary"
          disabled={!!error}
        >
          <ShieldCheck className="w-3 h-3" /> Ativar 2FA
        </Button>
      )}

      {!enabled && setup && (
        <div className="space-y-4 bg-secondary/30 p-4 rounded-lg">
          <div className="flex flex-col items-center gap-3">
            <div className="bg-white p-3 rounded-lg">
              <Suspense
                fallback={<div style={{ width: 180, height: 180 }} aria-label="Gerando QR code…" />}
              >
                <QRCodeSVG value={setup.uri} size={180} />
              </Suspense>
            </div>
            <p className="text-meta text-muted-foreground text-center">
              Escaneie com seu app autenticador, depois insira o código de 6 dígitos abaixo.
            </p>
            <code className="text-meta font-mono text-muted-foreground break-all">
              {setup.secret}
            </code>
          </div>
          <div className="flex gap-2">
            <Input
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="000000"
              maxLength={6}
              className="text-center font-mono tracking-widest"
            />
            <Button
              aria-label="Confirmar código"
              onClick={confirmSetup}
              disabled={busy || token.length !== 6}
              size="sm"
            >
              {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
            </Button>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSetup(null)}
            className="w-full text-meta"
          >
            Cancelar
          </Button>
        </div>
      )}

      {backupCodes && backupCodes.length > 0 && onEnabled && (
        <Button onClick={onEnabled} size="sm">
          Guardei os códigos, continuar
        </Button>
      )}

      {enabled && !backupCodes && (
        <Button
          onClick={handleDisable}
          variant="outline"
          size="sm"
          disabled={busy}
          className="gap-2 text-destructive"
        >
          <ShieldOff className="w-3 h-3" /> Desativar 2FA
        </Button>
      )}
    </Card>
  );
}
