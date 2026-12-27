export interface ComponenteOrfao {
  arquivo: string;
  linhas: number;
}

export interface MedicaoOrfaos {
  /** Arquivos medidos, com ou sem consumidor. */
  candidatos: number;
  grau1: ComponenteOrfao[];
  transitivos: ComponenteOrfao[];
  linhasTotais: number;
}

export const DIRS_NAO_UI: string[];

export function medirOrfaosEm(raiz: string, dirsCandidatos: string[]): MedicaoOrfaos;
export function medirComponentesOrfaos(raiz: string): MedicaoOrfaos;
export function medirOrfaosNaoUi(raiz: string): MedicaoOrfaos;
export function medirInalcancaveis(raiz: string): string[];
