/**
 * radarFontesService — lista administrada das fontes do radar de concorrentes.
 *
 * Toda leitura e escrita passa pelas funções `radar_fonte*` do banco
 * (migration 20261230124000_radar_fontes_monitoradas), que conferem quem chama e
 * aplicam as regras. Enquanto a migration não estiver aplicada o PostgREST responde
 * PGRST202 e a tela mostra "ainda não liberada" em vez de erro.
 */
import { rpcCall } from '@/lib/supabaseExtended';
import {
  mensagemDoRadar,
  type RadarFonte,
  type RadarFonteEstado,
  type RadarHistorico,
} from '@/lib/radarFontes';

export const RADAR_AUSENTE = 'radar_ausente';
export const RADAR_SEM_PERMISSAO = 'radar_sem_permissao';

/** Erro do radar com o código original, para a tela decidir o que mostrar. */
export class RadarErro extends Error {
  readonly codigo: string;

  constructor(codigo: string) {
    super(mensagemDoRadar(codigo));
    this.name = 'RadarErro';
    this.codigo = codigo;
  }
}

/** PGRST202 = função inexistente no schema cache (migration ainda não aplicada). */
function ehAusente(error: { code?: string; message?: string }): boolean {
  return (
    error.code === 'PGRST202' ||
    /could not find the function|does not exist/i.test(error.message ?? '')
  );
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpcCall(fn, args ?? {});
  if (error) {
    if (ehAusente(error)) throw new RadarErro(RADAR_AUSENTE);
    if (error.code === '42501') throw new RadarErro(RADAR_SEM_PERMISSAO);
    throw new RadarErro(error.message ?? '');
  }
  return data as T;
}

export type RadarFonteDados = Partial<
  Omit<
    RadarFonte,
    'id' | 'estado' | 'criado_por' | 'criado_em' | 'atualizado_por' | 'atualizado_em'
  >
>;

export const radarFontesService = {
  listar: () => rpc<RadarFonte[]>('radar_fontes_listar'),

  /** `id` nulo inclui; campo ausente em `dados` fica como estava. */
  salvar: (id: string | null, dados: RadarFonteDados) =>
    rpc<RadarFonte>('radar_fonte_salvar', { p_id: id, p_dados: dados }),

  mudarEstado: (id: string, estado: RadarFonteEstado) =>
    rpc<RadarFonte>('radar_fonte_mudar_estado', { p_id: id, p_estado: estado }),

  historico: (id: string) => rpc<RadarHistorico[]>('radar_fonte_historico_listar', { p_id: id }),
};
