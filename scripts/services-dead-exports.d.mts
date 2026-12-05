export interface ExportOrfao {
  arquivo: string;
  nome: string;
}

export interface MedicaoExportsMortos {
  /** Soma das tres categorias. */
  total: number;
  /** (i) nenhum consumidor: nem barril, nem teste. */
  i: ExportOrfao[];
  /** (ii) vivo apenas porque o modulo esta no barril. */
  ii: ExportOrfao[];
  /** (iii) vivo apenas em teste. */
  iii: ExportOrfao[];
}

export declare function medirExportsMortos(ROOT?: string): MedicaoExportsMortos;
