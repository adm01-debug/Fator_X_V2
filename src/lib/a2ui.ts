/**
 * A2UI — spec de UI estruturada emitida por agentes.
 * Contrato de transporte: um bloco ```a2ui com uma linha JSON por widget.
 */

export interface UIWidget {
  type: 'table' | 'form' | 'chart' | 'card' | 'progress' | 'alert' | 'code' | 'text' | 'list';
  title?: string;
  data: Record<string, unknown>;
}

/**
 * Separa do texto da resposta os widgets declarados em blocos ```a2ui.
 * Linha malformada é ignorada para não quebrar a conversa.
 */
export function parseWidgets(text: string): { text: string; widgets: UIWidget[] } {
  const widgets: UIWidget[] = [];
  const semBlocos = text.replace(/```a2ui\s*\n([\s\S]*?)```/g, (_bloco: string, corpo: string) => {
    for (const linha of corpo.split('\n')) {
      const t = linha.trim();
      if (!t) continue;
      try {
        const obj = JSON.parse(t) as { type?: unknown; data?: unknown };
        if (
          obj &&
          typeof obj.type === 'string' &&
          typeof obj.data === 'object' &&
          obj.data !== null
        ) {
          widgets.push(obj as UIWidget);
        }
      } catch {
        // linha malformada é ignorada
      }
    }
    return '';
  });
  return { text: semBlocos.replace(/\n{3,}/g, '\n\n').trim(), widgets };
}
