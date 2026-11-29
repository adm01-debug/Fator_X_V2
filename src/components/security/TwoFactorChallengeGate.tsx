/**
 * Monta o desafio de segundo fator enquanto `pending2fa` estiver ativo.
 * Fica acima das rotas para que a sessao parcial nunca veja o app.
 */
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { TwoFactorChallenge } from './TwoFactorChallenge';

export function TwoFactorChallengeGate() {
  const { pending2fa, clearPending2fa } = useAuth();
  const navigate = useNavigate();

  if (!pending2fa) return null;

  return (
    <TwoFactorChallenge
      open
      onCancel={() => {
        void clearPending2fa().then(() => navigate('/auth', { replace: true }));
      }}
      onVerified={() => {
        window.location.replace('/');
      }}
    />
  );
}
