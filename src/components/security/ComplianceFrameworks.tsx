import { useState, useEffect } from 'react';
import { Shield, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { getSecurityPosture } from '@/services/securityService';
import { complianceService } from '@/services/complianceService';
import { getWorkspaceId } from '@/lib/agentService';

export function ComplianceFrameworks() {
  const [frameworks, setFrameworks] = useState<
    Array<{ name: string; status: string; coverage: number; base?: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [verificados, setVerificados] = useState({ checksPassados: 0, checksTotal: 0 });

  useEffect(() => {
    (async () => {
      // Cobertura = controles de postura realmente verificados no workspace,
      // separados por familia. Nao existe bonus: SOC 2 e ISO 27001 exigem
      // auditoria externa e ficam explicitamente sem atestacao.
      let itensPostura: Array<{ status?: string | null; category?: string | null }> = [];
      try {
        itensPostura = (await getSecurityPosture()) as unknown as typeof itensPostura;
      } catch {
        /* posture unavailable */
      }
      // Com catálogo de controles e relatório gerado, vale o resultado do relatório mais novo.
      const doCatalogo = new Map<string, { aprovados: number; total: number }>();
      try {
        const [catalogo, relatorios] = await Promise.all([
          complianceService.listFrameworks(),
          complianceService.listReports(await getWorkspaceId()),
        ]);
        for (const r of relatorios) {
          const codigo = catalogo.find((f) => f.id === r.framework_id)?.code.toUpperCase();
          if (!codigo || doCatalogo.has(codigo) || r.total_controls === 0) continue;
          doCatalogo.set(codigo, { aprovados: r.passed_controls, total: r.total_controls });
        }
      } catch {
        /* sem catálogo legível: fica a postura, e o cartão diz qual base usou */
      }

      const checksPassados = itensPostura.filter((c) => c.status === 'pass').length;
      const checksTotal = itensPostura.length;
      const percentual = checksTotal > 0 ? Math.round((checksPassados / checksTotal) * 100) : 0;
      const statusOf = (v: number) => (v >= 90 ? 'compliant' : v >= 60 ? 'partial' : 'in_progress');

      const medir = (name: string) => {
        const c = doCatalogo.get(name);
        const coverage = c ? Math.round((c.aprovados / c.total) * 100) : percentual;
        const base = c ? `${c.aprovados} de ${c.total} controles do catálogo` : 'pela postura';
        return { name, status: statusOf(coverage), coverage, base };
      };

      setFrameworks([
        medir('LGPD'),
        medir('GDPR'),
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
            {fw.base && <p className="text-meta text-muted-foreground mt-1">{fw.base}</p>}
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
