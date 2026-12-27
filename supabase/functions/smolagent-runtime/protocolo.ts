/**
 * O que trafega entre o agente e a tela: a leitura da fala do modelo (ReAct) e os 16 eventos do AG-UI
 * (`src/lib/ag-ui/protocol.ts`).
 */

/** Objeto JSON que começa em `inicio`, com chaves aninhadas e chaves dentro de texto. */
export function extrairObjeto(texto: string, inicio: number): string | null {
  let nivel = 0;
  let emTexto = false;
  for (let i = inicio; i < texto.length; i++) {
    const c = texto[i];
    if (emTexto) {
      if (c === '\\') i++;
      else if (c === '"') emTexto = false;
    } else if (c === '"') emTexto = true;
    else if (c === '{') nivel++;
    else if (c === '}' && --nivel === 0) return texto.slice(inicio, i + 1);
  }
  return null;
}

/** `Action` e `Action Input` da fala. A regex antiga parava no primeiro `}` e cortava lista de objetos. */
export function lerAcao(fala: string): { nome: string; entrada: string } | null {
  const nome = /Action:\s*(\S+)/.exec(fala)?.[1]?.trim();
  const campo = /Action Input:\s*(?=\{)/.exec(fala);
  if (!nome || !campo) return null;
  const entrada = extrairObjeto(fala, campo.index + campo[0].length);
  return entrada === null ? null : { nome, entrada };
}

export type Emissor = (type: string, data?: Record<string, unknown>) => void;

/** Carimba cada evento com hora e execução. Os dados vão na raiz, como as telas já leem. */
export function criarEmissor(escrever: (evento: Record<string, unknown>) => void): Emissor {
  const runId = crypto.randomUUID();
  return (type, data = {}) => escrever({ ...data, type, runId, timestamp: Date.now() });
}

export const INSTRUCAO_A2UI = `When the answer has a table, a chart, a checklist or an alert, you may add to the Final Answer ONE block that the screen draws, with one JSON object per line:
\`\`\`a2ui
{"type":"table","title":"Title","data":{"columns":["Item","Qty"],"rows":[{"Item":"Mug","Qty":"10"}]}}
{"type":"chart","title":"Title","data":{"series":[{"label":"Jan","value":10}],"unit":"orders"}}
{"type":"list","title":"Title","data":{"items":["first","second"]}}
{"type":"alert","data":{"severity":"warning","message":"text"}}
\`\`\`
Always write the conclusion in plain text too, and only put data you obtained from tools in the block.`;
