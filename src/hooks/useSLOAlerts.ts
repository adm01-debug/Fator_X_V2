/**
 * Nexus Agents Studio — useSLOAlerts
 * Polls SLO summary every 5 minutes and toasts on breach.
 * Mounted once in App.tsx for authenticated users.
 */
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { fetchSLOSummary, type SLOSummary } from '@/lib/slo/sloService';
import { SLO_TARGETS, latencyStatus, successRateStatus } from '@/lib/slo/sloTargets';
import { logger } from '@/lib/logger';

const POLL_MS = 5 * 60_000;
const NOTIFIED_KEY = 'nexus-slo-last-alert';

// A RPC de produção pode responder sem os números (versão provisória do banco):
// sem eles, `latencyStatus(undefined)` dá 'breached' e o toast sai com "undefinedms".
function temNumerosDeSLO(summary: SLOSummary | null | undefined): summary is SLOSummary {
  return (
    !!summary &&
    Number.isFinite(summary.total_traces) &&
    Number.isFinite(summary.p95_latency_ms) &&
    Number.isFinite(summary.success_rate)
  );
}

export function useSLOAlerts() {
  const { user } = useAuth();
  // Identidade, nao o objeto: o refresh de token entrega um `user` novo com o
  // mesmo id, e o efeito remontaria (etapa 270).
  const userId = user?.id;
  const timerRef = useRef<number | null>(null);
  // Etapa 272: dentro do Router, o toast troca de rota em vez de recarregar o
  // bundle inteiro (o Mounter saiu de App.tsx para o AuthGuardLayout).
  const navigate = useNavigate();

  useEffect(() => {
    if (!userId) return;

    let cancelled = false;

    const check = async () => {
      try {
        const summary = await fetchSLOSummary(1); // last hour
        if (cancelled || !temNumerosDeSLO(summary) || summary.total_traces === 0) return;

        const breaches: string[] = [];
        if (latencyStatus(summary.p95_latency_ms, SLO_TARGETS.p95LatencyMs) === 'breached') {
          breaches.push(
            `Latência P95 ${summary.p95_latency_ms}ms (alvo ${SLO_TARGETS.p95LatencyMs}ms)`,
          );
        }
        if (successRateStatus(summary.success_rate) === 'breached') {
          breaches.push(
            `Taxa de sucesso ${summary.success_rate}% (alvo ${SLO_TARGETS.successRatePct}%)`,
          );
        }

        if (breaches.length === 0) return;

        // Dedupe: only fire once per hour per breach signature
        const sig = breaches.join('|');
        const last = sessionStorage.getItem(NOTIFIED_KEY);
        if (last === sig) return;
        sessionStorage.setItem(NOTIFIED_KEY, sig);

        toast.error('SLO violado', {
          description: breaches.join(' · '),
          duration: 10_000,
          action: {
            label: 'Ver dashboard',
            // O sonner pinta o botão com `bg-primary`; contra o texto branco isso dá
            // 2.84:1, abaixo do 4.5:1 do WCAG AA, e o axe do E2E reprova a tela de
            // login. Inverter as duas cores restaura o contraste.
            actionButtonStyle: {
              backgroundColor: 'hsl(var(--primary-foreground))',
              color: 'hsl(var(--primary))',
            },
            onClick: () => {
              navigate('/observability/slo');
            },
          },
        });
      } catch (err) {
        // Consulta de fundo: a falha aparece no painel de SLO, não vira erro a cada 5 min.
        logger.warn('SLO poll failed:', err);
      }
    };

    check(); // immediate
    timerRef.current = window.setInterval(check, POLL_MS);

    return () => {
      cancelled = true;
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [userId, navigate]);
}
