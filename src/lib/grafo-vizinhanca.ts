/** Vizinhança e caminho mais curto num grafo já carregado (arestas valem nos dois sentidos). */
export interface ArestaDoGrafo {
  source: string;
  target: string;
  label: string;
}

export interface PassoDoGrafo {
  /** Nó alcançado por esta aresta. */
  id: string;
  label: string;
}

export function vizinhos(edges: ArestaDoGrafo[], id: string): PassoDoGrafo[] {
  const passos: PassoDoGrafo[] = [];
  for (const e of edges) {
    if (e.source === id) passos.push({ id: e.target, label: e.label });
    else if (e.target === id) passos.push({ id: e.source, label: e.label });
  }
  return passos;
}

/** Passos de `de` até `ate`, o menor número possível; `null` quando não há ligação. */
export function caminhoMaisCurto(
  edges: ArestaDoGrafo[],
  de: string,
  ate: string,
): PassoDoGrafo[] | null {
  if (de === ate) return [];
  const ligacoes = new Map<string, PassoDoGrafo[]>();
  const ligar = (a: string, passo: PassoDoGrafo) =>
    ligacoes.set(a, [...(ligacoes.get(a) ?? []), passo]);
  for (const e of edges) {
    ligar(e.source, { id: e.target, label: e.label });
    ligar(e.target, { id: e.source, label: e.label });
  }
  const chegada = new Map<string, { anterior: string; passo: PassoDoGrafo }>();
  const fila = [de];
  for (let i = 0; i < fila.length; i++) {
    for (const passo of ligacoes.get(fila[i]) ?? []) {
      if (passo.id === de || chegada.has(passo.id)) continue;
      chegada.set(passo.id, { anterior: fila[i], passo });
      if (passo.id === ate) {
        const caminho: PassoDoGrafo[] = [];
        for (let no = ate; no !== de; no = chegada.get(no)!.anterior) {
          caminho.unshift(chegada.get(no)!.passo);
        }
        return caminho;
      }
      fila.push(passo.id);
    }
  }
  return null;
}
