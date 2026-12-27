import type { OracleResult } from '@/stores/oracleStore';
import type { jsPDF as JsPDFType } from 'jspdf';

export { downloadText } from './downloadText';

type AutoTableDoc = JsPDFType & {
  autoTable: (options: Record<string, unknown>) => void;
  lastAutoTable: { finalY: number };
};

// jspdf (~370 KB) carrega só quando o usuário pede o PDF, nunca no boot.
async function novoDoc(): Promise<AutoTableDoc> {
  const [{ jsPDF }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  return new jsPDF() as AutoTableDoc;
}

// ═══ MARKDOWN EXPORT ═══

/** `null` = a revisão entre pares não mediu. */
const porcento = (v: number | null): string => (v === null ? 'não medido' : `${v}%`);
/** `null` = o gateway não conhece o preço do modelo. */
const dolares = (v: number | null): string => (v === null ? 'não medido' : `$${v.toFixed(4)}`);

export function exportToMarkdown(
  query: string,
  results: OracleResult,
  presetName: string,
  mode: string,
  chairmanModel: string,
): string {
  const lines: string[] = [];
  const date = new Date().toLocaleString('pt-BR');

  lines.push(`# 🔮 Resultado do Oráculo`);
  lines.push(`> ${date}\n`);
  lines.push(`## Configuração`);
  lines.push(`| Campo | Valor |`);
  lines.push(`|---|---|`);
  lines.push(`| Modo | ${mode} |`);
  lines.push(`| Preset | ${presetName} |`);
  lines.push(`| Chairman | ${chairmanModel} |`);
  lines.push(`| Modelos | ${results.metrics.models_used} |`);
  lines.push(`| Confiança | ${porcento(results.confidence_score)} |`);
  lines.push(`| Consenso | ${porcento(results.consensus_degree)} |`);
  lines.push(``);

  lines.push(`## Pergunta`);
  lines.push(`${query}\n`);

  lines.push(`## Resposta Sintetizada`);
  lines.push(`${results.final_response}\n`);

  if (results.stage1_results?.length) {
    lines.push(`## Respostas Individuais`);
    results.stage1_results.forEach((r, i) => {
      lines.push(`### ${i + 1}. ${r.model} — ${r.persona}`);
      if (r.thinking) {
        lines.push(`<details><summary>💭 Raciocínio</summary>\n\n${r.thinking}\n</details>\n`);
      }
      lines.push(`${r.content}\n`);
      lines.push(
        `- Tokens: ${r.tokens.total.toLocaleString()} | Custo: ${dolares(r.cost_usd)} | Latência: ${(r.latency_ms / 1000).toFixed(1)}s\n`,
      );
    });
  }

  if (results.consensus_points?.length) {
    lines.push(`## Mapa de Consenso`);
    const models = [
      ...new Set(
        results.consensus_points.flatMap((p) => p.modelPositions?.map((mp) => mp.model) || []),
      ),
    ];
    if (models.length > 0) {
      const shortName = (m: string) => m.split('/').pop() || m;
      lines.push(`| Ponto | ${models.map(shortName).join(' | ')} | Status |`);
      lines.push(`|---|${models.map(() => '---|').join('')}---|`);
      results.consensus_points.forEach((p) => {
        const posIcon: Record<string, string> = {
          agree: '✅',
          disagree: '❌',
          partially_agree: '⚠️',
          not_mentioned: '—',
        };
        const levelIcon: Record<string, string> = {
          strong: '🟢',
          partial: '🟡',
          disputed: '🔴',
          unique: '🔵',
        };
        const positions = models.map((m) => {
          const pos = p.modelPositions?.find((mp) => mp.model === m);
          return posIcon[pos?.position || 'not_mentioned'];
        });
        lines.push(
          `| ${p.claim} | ${positions.join(' | ')} | ${levelIcon[p.consensusLevel] || '—'} |`,
        );
      });
    } else {
      results.consensus_points.forEach((p) => {
        lines.push(`- **${p.claim}**: ${p.consensusLevel}`);
      });
    }
    lines.push(``);
  }

  lines.push(`## Métricas`);
  lines.push(`| Métrica | Valor |`);
  lines.push(`|---|---|`);
  lines.push(`| Tokens totais | ${results.metrics.total_tokens.toLocaleString()} |`);
  lines.push(`| Custo total | $${results.metrics.total_cost_usd.toFixed(4)} |`);
  lines.push(`| Tempo total | ${(results.metrics.total_latency_ms / 1000).toFixed(1)}s |`);

  return lines.join('\n');
}

// ═══ JSON EXPORT ═══

export function exportToJson(
  query: string,
  results: OracleResult,
  presetName: string,
  mode: string,
  chairmanModel: string,
) {
  return JSON.stringify(
    {
      metadata: {
        exported_at: new Date().toISOString(),
        mode,
        preset: presetName,
        chairman: chairmanModel,
      },
      query,
      results,
    },
    null,
    2,
  );
}

// ═══ PDF EXPORT ═══

export async function exportToPdf(
  query: string,
  results: OracleResult,
  presetName: string,
  mode: string,
  chairmanModel: string,
) {
  const doc = await novoDoc();
  const date = new Date().toLocaleString('pt-BR');

  // Header
  doc.setFontSize(22);
  doc.setTextColor(40, 40, 40);
  doc.text('Relatorio de Auditoria - Oraculo', 14, 22);

  doc.setFontSize(10);
  doc.setTextColor(100, 100, 100);
  doc.text(`Data: ${date}`, 14, 30);
  doc.text(`Modo: ${mode} | Preset: ${presetName}`, 14, 35);

  // Stats Table
  doc.autoTable({
    startY: 45,
    head: [['Metrica', 'Valor']],
    body: [
      ['Confianca', porcento(results.confidence_score)],
      ['Consenso', porcento(results.consensus_degree)],
      ['Chairman', chairmanModel],
      ['Custo Total', `$${results.metrics.total_cost_usd.toFixed(4)}`],
      ['Tempo Total', `${(results.metrics.total_latency_ms / 1000).toFixed(1)}s`],
      ['Tokens', results.metrics.total_tokens.toLocaleString()],
    ],
    theme: 'striped',
    headStyles: { fillColor: [79, 70, 229] },
  });

  // Query section
  const finalY = doc.lastAutoTable.finalY + 10;
  doc.setFontSize(14);
  doc.setTextColor(40, 40, 40);
  doc.text('Pergunta:', 14, finalY);
  doc.setFontSize(11);
  doc.setTextColor(60, 60, 60);
  const queryLines = doc.splitTextToSize(query, 180);
  doc.text(queryLines, 14, finalY + 7);

  // Synthesis section
  const synthesisY = finalY + queryLines.length * 6 + 15;
  doc.setFontSize(14);
  doc.setTextColor(40, 40, 40);
  doc.text('Sintese do Presidente:', 14, synthesisY);
  doc.setFontSize(10);
  doc.setTextColor(60, 60, 60);
  const synthesisLines = doc.splitTextToSize(results.final_response, 180);
  doc.text(synthesisLines, 14, synthesisY + 7);

  // Final page for details if needed
  if (results.stage1_results?.length) {
    doc.addPage();
    doc.setFontSize(16);
    doc.text('Respostas Individuais do Conselho', 14, 22);

    results.stage1_results.forEach((r, i) => {
      doc.addPage();
      doc.setFontSize(16);
      doc.setTextColor(40, 40, 40);
      doc.text(`Membro ${i + 1}: ${r.persona}`, 14, 20);
      doc.setFontSize(10);
      doc.setTextColor(100, 100, 100);
      doc.text(`Modelo: ${r.model}${r.failover ? ' (FAILOVER UTILIZADO)' : ''}`, 14, 27);

      doc.autoTable({
        startY: 35,
        head: [['Atributo', 'Valor']],
        body: [
          ['Tokens', r.tokens.total.toLocaleString()],
          ['Custo', `${dolares(r.cost_usd)}`],
          ['Latência', `${(r.latency_ms / 1000).toFixed(1)}s`],
        ],
        theme: 'grid',
        styles: { fontSize: 8 },
      });

      const nextY = doc.lastAutoTable.finalY + 10;
      doc.setFontSize(12);
      doc.setTextColor(40, 40, 40);
      doc.text('Resposta:', 14, nextY);

      doc.setFontSize(9);
      doc.setTextColor(60, 60, 60);
      const memberLines = doc.splitTextToSize(r.content, 180);
      doc.text(memberLines, 14, nextY + 7);

      if (r.thinking) {
        doc.addPage();
        doc.setFontSize(12);
        doc.text('Raciocínio Interno (Thinking):', 14, 20);
        doc.setFontSize(8);
        doc.setTextColor(120, 120, 120);
        const thinkingLines = doc.splitTextToSize(r.thinking, 180);
        doc.text(thinkingLines, 14, 27);
      }
    });
  }

  doc.save(`oraculo_auditoria_${Date.now()}.pdf`);
}
