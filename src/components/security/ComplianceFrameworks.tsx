import { useState, useEffect } from 'react';
import { Shield, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { getSecurityPosture, listGuardrailPolicies, getAuditLog } from '@/services/securityService';

/**
 * Etapa 291 do `docs/qa/04-PLANO.md`: a versao anterior somava heuristicas ao
 * placar de postura (dez pontos para LGPD, oitenta por cento mais quinze para
 * SOC 2) e imprimia o resultado com cara de auditoria. SOC 2 e ISO 27001 sao
 * atestacoes emitidas por auditor externo e nao existe nenhuma no repositorio —
 * mostrar "62%" ao lado de "SOC 2" alega conformidade que ninguem verificou.
 * Agora cada framework exibe os controles que o proprio sistema mede, e os que
 * dependem de auditor aparecem como "sem atestacao".
 */

type Medida = 'medida' | 'sem-atestacao';

interface Framework {
  name: string;
  medido: boolean;
  itens: Array<{ rotulo: string; ok: boolean; detalhe?: string }>;
  coverage: number;
  estado: Medida;
}

export function ComplianceFrameworks() {
  const [frameworks, setFrameworks] = useState<Framework[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      let checksPassados = 0;
      let checksTotal = 0;
      let temGuardrails = false;
      let temLogs = false;
      try {
        const p = await getSecurityPosture();
        checksTotal = p.length;
        checksPassados = p.filter((c) => c.status === 'pass').length;
      } catch {
        /* postura indisponível */
      }
      try {
        const g = await listGuardrailPolicies();
        temGuardrails = g.some((x: { is_enabled?: boolean | null }) => x.is_enabled === true);
      } catch {
        /* guardrails indisponíveis */
      }
      try {
        const l = await getAuditLog({ limit: 1 });
        temLogs = l.length > 0;
      } catch {
        /* trilha de auditoria indisponível */
      }

      const postura = checksTotal > 0 ? Math.round((checksPassados / checksTotal) * 100) : 0;
      const itensPostura = [
        {
          rotulo: 'Controles técnicos de postura',
          ok: checksTotal > 0 && postura >= 100,
          detalhe: `${postura}% (${checksPassados}/${checksTotal})`,
        },
        { rotulo: 'Guardrails de IA ativos', ok: temGuardrails },
        { rotulo: 'Trilha de auditoria com registros', ok: temLogs },
      ];
      const cobertura = Math.round(
        (itensPostura.filter((i) => i.ok).length / itensPostura.length) * 100,
      );

      setFrameworks([
        { name: 'LGPD', medido: true, itens: itensPostura, coverage: cobertura, estado: 'medida' },
        { name: 'GDPR', medido: true, itens: itensPostura, coverage: cobertura, estado: 'medida' },
        { name: 'SOC 2', medido: false, itens: [], coverage: 0, estado: 'sem-atestacao' },
        { name: 'ISO 27001', medido: false, itens: [], coverage: 0, estado: 'sem-atestacao' },
      ]);
    })().finally(() => setLoading(false));
  }, []);

  if (loading)
    return (
      <div className="nexus-card flex items-center justify-center py-8">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );

  return (
    <div className="nexus-card">
      <h3 className="text-body-sm font-heading font-semibold text-foreground mb-4 flex items-center gap-2">
        <Shield className="h-4 w-4 text-primary" /> Frameworks de compliance
      </h3>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {frameworks.map((fw) => (
          <div
            key={fw.name}
            className="p-3 rounded-lg bg-secondary/30 border border-border/30 text-center"
          >
            <p className="text-body-sm font-heading font-bold text-foreground">{fw.name}</p>
            {fw.estado === 'medida' ? (
              <>
                <div className="mt-2 h-1.5 rounded-full bg-secondary overflow-hidden">
                  <div
                    className="h-full rounded-full nexus-gradient-bg transition-all"
                    style={{ width: `${fw.coverage}%` }}
                  />
                </div>
                <div className="flex items-center justify-between mt-2">
                  <span className="text-meta text-muted-foreground">
                    {fw.coverage}% dos controles
                  </span>
                  <Badge
                    variant="outline"
                    className={`text-meta ${fw.coverage === 100 ? 'border-nexus-emerald/30 text-nexus-emerald' : fw.coverage >= 50 ? 'border-nexus-amber/30 text-nexus-amber' : 'border-muted-foreground/30 text-muted-foreground'}`}
                  >
                    {fw.coverage === 100
                      ? 'Completo'
                      : fw.coverage >= 50
                        ? 'Parcial'
                        : 'Incompleto'}
                  </Badge>
                </div>
                <ul className="mt-2 space-y-0.5 text-left">
                  {fw.itens.map((item) => (
                    <li
                      key={item.rotulo}
                      className="text-meta text-muted-foreground flex items-start gap-1"
                    >
                      <span className={item.ok ? 'text-nexus-emerald' : 'text-muted-foreground'}>
                        {item.ok ? '✓' : '○'}
                      </span>
                      <span className="flex-1">
                        {item.rotulo}
                        {item.detalhe ? ` — ${item.detalhe}` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <>
                <div className="mt-3 text-meta text-muted-foreground">
                  Atestação emitida por auditor externo. Não há relatório anexado ao sistema, então
                  não há percentual a exibir.
                </div>
                <Badge
                  variant="outline"
                  className="text-meta mt-2 border-muted-foreground/30 text-muted-foreground"
                >
                  Sem atestação
                </Badge>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
