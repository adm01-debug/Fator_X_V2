/**
 * Desafio de segundo fator pos-login.
 *
 * `verify_my_2fa` existia no banco sem nenhum chamador: quem tinha 2FA ativo
 * entrava direto. Este modal fecha o fluxo e aceita tanto o codigo do app
 * autenticador quanto um dos codigos de recuperacao (que e consumido).
 */
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Loader2, ShieldCheck, AlertTriangle } from 'lucide-react';

interface Props {
  open: boolean;
  onCancel: () => void;
  onVerified: () => void;
}

export function TwoFactorChallenge({ open, onCancel, onVerified }: Props) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lowBackup, setLowBackup] = useState(false);
  const busyRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Foco programatico: o dialogo e modal e o campo e a unica acao util.
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  async function submit() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const { data, error: rpcError } = await supabase.rpc('verify_my_2fa_or_backup', {
        _code: code,
      });
      if (rpcError) {
        setError(rpcError.message);
        return;
      }
      const row = Array.isArray(data) ? data[0] : data;
      if (!row?.ok) {
        setError('Código inválido ou expirado.');
        return;
      }
      setCode('');
      // `onVerified` sai desta tela: com poucos códigos, espera a pessoa ler o aviso.
      if (row.used_backup && Number(row.remaining_backup ?? 0) <= 2) {
        setLowBackup(true);
        return;
      }
      onVerified();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) onCancel();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-primary" />
            Verificação em duas etapas
          </DialogTitle>
          <DialogDescription>
            Digite o código de 6 dígitos do seu app autenticador ou use um código de recuperação.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <Input
            ref={inputRef}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !lowBackup) void submit();
            }}
            placeholder="000000 ou código de recuperação"
            className="text-center font-mono tracking-widest"
            maxLength={20}
          />

          {error && <p className="text-meta text-destructive">{error}</p>}

          {lowBackup && (
            <p className="text-meta text-nexus-amber flex items-start gap-1">
              <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" />
              Restam poucos códigos de recuperação. Gere novos em Segurança.
            </p>
          )}

          <div className="flex gap-2">
            <Button variant="ghost" onClick={onCancel} className="flex-1">
              Sair
            </Button>
            {lowBackup ? (
              <Button onClick={onVerified} className="flex-1">
                Continuar
              </Button>
            ) : (
              <Button
                onClick={() => void submit()}
                disabled={busy || code.trim().length < 6}
                className="flex-1"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Verificar'}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
