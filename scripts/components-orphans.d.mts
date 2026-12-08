export interface ComponenteOrfao {
  arquivo: string;
  linhas: number;
}

export interface MedicaoOrfaos {
  grau1: ComponenteOrfao[];
  transitivos: ComponenteOrfao[];
  linhasTotais: number;
}

export function medirComponentesOrfaos(raiz: string): MedicaoOrfaos;
