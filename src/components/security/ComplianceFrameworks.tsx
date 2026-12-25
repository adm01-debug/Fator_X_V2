import { useState, useEffect } from 'react';
import { Shield, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { getSecurityPosture, listGuardrailPolicies, getAuditLog } from '@/services/securityService';

export function ComplianceFrameworks() {
  const [frameworks, setFrameworks] = useState<
    Array<{ name: string; status: string; coverage: number }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [verificados, setVerificados] = useState({ checksPassados: 0, checksTotal: 0 });

  useEffect(() => {
    (async () => {
      // Cobertura = controles de postura realmente verificados no workspace,
      // separados por familia. Nao existe bonus: SOC 2 e ISO 27001 exigem
      // auditoria externa e ficam explicitamente sem atestacao.
      let itensPostura: Array<{ status?: string | null; category?: string | null }> = [];
      let hasGuardrails = false;
      let hasLogs = false;
      try {
        itensPostura = (await getSecurityPosture()) as unknown as typeof itensPostura;
      } catch {
        /* posture unavailable */
      }
      try {
        const g = await listGuardrailPolicies();
        hasGuardrails = g.some((x: { is_enabled?: boolean | null }) => x.is_enabled === true);
      } catch {
        /* guardrails unavailable */
      }
      try {
        const l = await getAuditLog({ limit: 1 });
        hasLogs = l.length > 0;
      } catch {
        /* audit log unavailable */
      }

      const checksPassados = itensPostura.filter((c) => c.status === 'pass').length;
      const checksTotal = itensPostura.length;
      const percentual = checksTotal > 0 ? Math.round((checksPassados / checksTotal) * 100) : 0;
      // Guardrail ativo e trilha de auditoria sao controles LGPD/GDPR de
      // verdade (art. 46 e art. 30), contados como itens verificados.
      const extrasLgpd = [hasGuardrails, hasLogs].filter(Boolean).length;
      const lgpd =
        checksTotal + extrasLgpd > 0
          ? Math.round(((checksPassados + extrasLgpd) / (checksTotal + extrasLgpd)) * 100)
          : 0;
      const statusOf = (v: number) => (v >= 90 ? 'compliant' : v >= 60 ? 'partial' : 'in_progress');

      setFrameworks([
        { name: 'LGPD', status: statusOf(lgpd), coverage: lgpd },
        { name: 'GDPR', status: statusOf(percentual), coverage: percentual },
        { name: 'SOC 2', status: 'sem-atestacao', coverage: 0 },
        { name: 'ISO 27001', status: 'sem-atestacao', coverage: 0 },
      ]);
      setVerificados({ checksPassados, checksTotal });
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
        <Shield className="h-4 w-4 text-primary" /> Compliance Frameworks
      </h3>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {frameworks.map((fw) => (
          <div
            key={fw.name}
            className="p-3 rounded-lg bg-secondary/30 border border-border/30 text-center"
          >
            <p className="text-body-sm font-heading font-bold text-foreground">{fw.name}</p>
            <div className="mt-2 h-1.5 rounded-full bg-secondary overflow-hidden">
              <div
                className="h-full rounded-full nexus-gradient-bg transition-all"
                style={{ width: `${fw.coverage}%` }}
              />
            </div>
            <div className="flex items-center justify-between mt-2">
              <span className="text-meta text-muted-foreground">
                {fw.status === 'sem-atestacao' ? 'Sem atestação' : `${fw.coverage}%`}
              </span>
              <Badge
                variant="outline"
                className={`text-meta ${fw.status === 'sem-atestacao' ? 'border-muted-foreground/30 text-muted-foreground' : ''} ${fw.status === 'compliant' ? 'border-nexus-emerald/30 text-nexus-emerald' : fw.status === 'partial' ? 'border-nexus-amber/30 text-nexus-amber' : 'border-muted-foreground/30 text-muted-foreground'}`}
              >
                {fw.status === 'sem-atestacao'
                  ? 'Sem atestação'
                  : fw.status === 'compliant'
                    ? 'Conforme'
                    : fw.status === 'partial'
                      ? 'Parcial'
                      : 'Planejado'}
              </Badge>
            </div>
          </div>
        ))}
      </div>
      <p className="text-meta text-muted-foreground mt-3">
        {verificados.checksTotal > 0
          ? `Base medida: ${verificados.checksPassados} de ${verificados.checksTotal} controles de postura verificados.`
          : 'Nenhum controle de postura verificado ainda.'}{' '}
        SOC 2 e ISO 27001 exigem auditoria externa.
      </p>
    </div>
  );
}
