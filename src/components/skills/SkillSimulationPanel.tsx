/**
 * SkillSimulationPanel - roda a bateria deterministica de cenarios da
 * biblioteca de skills (recomendador, compositor, skillbook e registry) e
 * mostra o veredito por suite e os gaps agrupados.
 *
 * Tudo roda no cliente, sem I/O: o mesmo conjunto de casos a cada execucao,
 * para que uma regressao apareca como diff de gap e nao como ruido.
 */
import { useState } from 'react';
import { FlaskConical, Play, RefreshCw } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { EmptyState } from '@/components/shared/EmptyState';
import { runSkillsSimulation, type SimSuite } from '@/lib/skills/skillsSimulation';
import { cn } from '@/lib/utils';

const SUITE_LABEL: Record<SimSuite, string> = {
  recommender: 'Recomendador',
  composer: 'Compositor',
  skillbook: 'Skillbook',
  registry: 'Registry',
};

const SHOW_GAPS = 8;

export function SkillSimulationPanel() {
  const [report, setReport] = useState(() => runSkillsSimulation());

  // A bateria executa centenas de cenarios: roda uma vez na montagem e so de
  // novo quando o curador pede para atualizar.

  const tone = report.failed === 0 ? 'positivo' : 'atencao';

  return (
    <Card className="border-border/60">
      <CardHeader className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-body">
              <FlaskConical className="h-4 w-4" className="h-4 w-4 text-nexus-purple" aria-hidden />
              Simulacao da biblioteca
            </CardTitle>
            <p className="mt-1 text-meta text-muted-foreground">
              {report.total} cenarios em {report.suites.length} suites -{' '}
              {report.elapsedMs} ms de execucao local.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="gap-2"
            onClick={() => setReport(runSkillsSimulation())}
          >
            <RefreshCw className="h-4 w-4" className="h-3.5 w-3.5" /> Rodar de novo
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {report.suites.map((s) => {
            const gaps = s.gaps;
            return (
              <div
                key={s.suite}
                className="rounded-lg border border-border/60 bg-card/40 p-3"
              >
                <p className="text-meta uppercase tracking-wide text-muted-foreground">
                  {SUITE_LABEL[s.suite]}
                </p>
                <p
                  className={cn(
                    'mt-1 text-xl font-semibold tabular-nums',
                    gaps === 0 ? 'text-nexus-emerald' : 'text-nexus-amber',
                  )}
                >
                  {s.passed}/{s.total}
                </p>
                <p className="mt-0.5 text-meta text-muted-foreground">
                  {gaps === 0 ? 'sem gaps' : `${gaps} gap(s)`}
                </p>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-meta">
          <Badge variant={tone === 'positivo' ? 'outline' : 'secondary'}>
            {report.passed} de {report.total} passaram
          </Badge>
          {report.failed > 0 ? (
            <span className="text-muted-foreground">
              {report.gaps.length} padrao(oes) de gap distintos
            </span>
          ) : null}
        </div>

        {report.gaps.length === 0 ? (
          <EmptyState className="h-4 w-4"
            icon={Play}
            title="Nenhum gap detectado"
            description="Todos os cenarios da bateria passaram no build atual."
            illustration="data"
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Suite</TableHead>
                <TableHead>Gap</TableHead>
                <TableHead className="text-right">Ocorrencias</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.gaps.slice(0, SHOW_GAPS).map((g) => (
                <TableRow key={g.gapKey}>
                  <TableCell className="text-meta text-muted-foreground">
                    {SUITE_LABEL[g.suite]}
                  </TableCell>
                  <TableCell>
                    <p className="text-body-sm">{g.sample.name}</p>
                    <p className="text-meta text-muted-foreground">
                      esperado: {g.sample.expected} - obtido: {g.sample.actual}
                    </p>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{g.occurrences}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {report.gaps.length > SHOW_GAPS ? (
          <p className="text-meta text-muted-foreground">
            Mostrando os {SHOW_GAPS} gaps mais frequentes de {report.gaps.length}.
          </p>
        ) : null}

      </CardContent>
    </Card>
  );
}