import { useState } from 'react';
import type { EvalRun, EvalResult } from '@/hooks/useAgentEvals';
import { Button } from '@/components/ui/button';
import { Table, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Download, FileJson, CheckCircle2, XCircle } from 'lucide-react';
import { toast } from 'sonner';

interface AuditReportProps {
  run: EvalRun;
  results: EvalResult[];
}

export function AuditReportDialog({ run, results }: AuditReportProps) {
  const [exporting, setExporting] = useState(false);

  const generateJSON = () => {
    const data = {
      run_metadata: run,
      results: results.map((r) => ({
        input: r.input,
        expected: r.expected,
        actual: r.actual,
        score: r.score,
        passed: r.passed,
        latency: r.latency_ms,
        reasoning: r.judge_reasoning,
      })),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `audit-report-${run.id.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('JSON exportado com sucesso');
  };

  const generatePDF = () => {
    setExporting(true);
    // Em um sistema real, usaríamos jspdf ou similar.
    // Aqui simularemos a geração de um relatório formatado para impressão.
    setTimeout(() => {
      window.print();
      setExporting(false);
      toast.success('Relatório gerado para impressão');
    }, 1000);
  };

  return (
    <div className="space-y-6 print:p-0">
      <div className="flex items-center justify-between border-b pb-4 print:hidden">
        <div>
          <h2 className="text-xl font-bold">Relatório de Auditoria</h2>
          <p className="text-meta text-muted-foreground">
            Auditoria detalhada da execução {run.id.slice(0, 8)}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={generateJSON} className="gap-2">
            <FileJson className="h-4 w-4" /> JSON
          </Button>
          <Button
            variant="default"
            size="sm"
            onClick={generatePDF}
            disabled={exporting}
            className="gap-2"
          >
            <Download className="h-4 w-4" /> {exporting ? 'Gerando...' : 'Exportar PDF'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          label="Pass Rate"
          value={`${((run.passed / (run.total_items || 1)) * 100).toFixed(1)}%`}
        />
        <StatCard label="Score Médio" value={Number(run.avg_score ?? 0).toFixed(2)} />
        <StatCard label="Latência Média" value={`${run.avg_latency_ms}ms`} />
        <StatCard label="Custo Total" value={`$${Number(run.total_cost_usd ?? 0).toFixed(4)}`} />
      </div>

      <div className="space-y-4">
        <h3 className="text-body-sm font-bold uppercase tracking-widest text-muted-foreground">
          Evidências de Execução
        </h3>
        <div className="border rounded-xl overflow-hidden">
          <Table className="w-full text-meta text-left">
            <TableHeadead className="bg-muted/50 border-b">
              <TableRow>
                <TableHead className="p-3">Status</TableHead>
                <TableHead className="p-3">Input</TableHead>
                <TableHead className="p-3">Score</TableHead>
                <TableHead className="p-3">Latência</TableHead>
              </TableRow>
            </TableHeader>
            <tbody className="divide-y">
              {results.map((r, i) => (
                <TableRow key={i} className="hover:bg-muted/20 transition-colors">
                  <TableCell className="p-3">
                    {r.passed ? (
                      <CheckCircle2 className="h-4 w-4 text-nexus-emerald" />
                    ) : (
                      <XCircle className="h-4 w-4 text-destructive" />
                    )}
                  </TableCell>
                  <TableCell className="p-3 font-medium max-w-[300px] truncate">{r.input}</TableCell>
                  <TableCell className="p-3 font-mono">{(r.score * 100).toFixed(0)}%</TableCell>
                  <TableCell className="p-3 text-muted-foreground">{r.latency_ms}ms</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>

      <div className="p-4 rounded-xl border border-dashed text-meta text-muted-foreground italic text-center">
        Este documento é uma trilha de auditoria digital gerada pelo Oráculo Nexus. Dados
        verificados contra modelos de referência.
      </div>
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="p-4 rounded-xl border bg-card/50">
      <p className="text-meta font-bold text-muted-foreground uppercase mb-1">{label}</p>
      <p className="text-title-sm font-black text-foreground">{value}</p>
    </div>
  );
}
