/**
 * Bloqueio para administrador sem segundo fator (etapa 11§1.A L290).
 *
 * Antes, o admin sem 2FA entrava normalmente e o fato só aparecia no log. O
 * `signIn` agora recusa a continuidade quando `is_mfa_valid_for_role()` reprova;
 * este gate mantém o app coberto enquanto o fator não estiver ativo e oferece a
 * ativação na hora, no mesmo lugar.
 */
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { TwoFactorSetup } from './TwoFactorSetup';

export function SecondFactorRequiredGate() {
  const { pendingMfaSetup, completePendingMfaSetup, signOut } = useAuth();

  if (!pendingMfaSetup) return null;

  return (
    <div
      className="fixed inset-0 z-modal flex items-center justify-center bg-background/95 backdrop-blur-sm p-4 overflow-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mfa-obrigatorio-titulo"
    >
      <Card className="w-full max-w-2xl my-8">
        <CardHeader>
          <CardTitle id="mfa-obrigatorio-titulo" className="flex items-center gap-2 text-title-sm">
            <ShieldAlert className="h-5 w-5 text-nexus-amber" />
            Segundo fator obrigatório para administradores
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-meta text-muted-foreground">
            A conta <span className="font-mono">{pendingMfaSetup.email}</span> administra o
            workspace e ainda não tem o segundo fator ativo. A política de acesso recusa sessões de
            administrador sem ele, então o sistema fica bloqueado até a ativação terminar.
          </p>
          <TwoFactorSetup onEnabled={completePendingMfaSetup} />
          <div className="flex justify-end">
            <Button variant="ghost" size="sm" onClick={() => void signOut()}>
              Sair da conta
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
