/**
 * Kit de eventos (RB-004): despachante assinado da outbox e recebedor genérico.
 *
 * Envelope único: { evento_id, tipo, versao, origem, ocorrido_em, ids, dados }.
 * `ids` são os identificadores universais da Parte 2.5 (`champions_pedido_id`,
 * `supply_pedido_compra_id`, ...). Toda entrega sai assinada (assinatura.ts) e
 * todo recebedor recusa evento sem assinatura válida.
 */
import { cabecalhosAssinados } from './assinatura.ts';
import { json, lerPostAssinado, UUID } from './http.ts';

export interface Envelope {
  evento_id: string;
  tipo: string;
  versao?: number;
  origem: string | null;
  ocorrido_em?: string | null;
  ids: Record<string, string>;
  dados: Record<string, unknown>;
}

const TIPO = /^[a-z0-9_]+(\.[a-z0-9_]+)+$/;
const NOME_ID = /^[a-z][a-z0-9]*(_[a-z0-9]+)*_id$/;

/** Valida o corpo recebido e devolve o envelope, ou o motivo da recusa. */
export function lerEnvelope(corpo: Record<string, unknown>): { envelope: Envelope } | { erro: string } {
  const { evento_id, tipo, origem, ocorrido_em, versao } = corpo;
  const ids = corpo.ids ?? {};
  const dados = corpo.dados ?? {};
  if (typeof evento_id !== 'string' || !UUID.test(evento_id)) return { erro: 'evento_id_invalido' };
  if (typeof tipo !== 'string' || !TIPO.test(tipo)) return { erro: 'tipo_invalido' };
  if (typeof dados !== 'object' || dados === null || Array.isArray(dados)) return { erro: 'dados_invalidos' };
  if (typeof ids !== 'object' || ids === null || Array.isArray(ids)) return { erro: 'ids_invalidos' };
  for (const [k, v] of Object.entries(ids)) {
    if (!NOME_ID.test(k) || typeof v !== 'string') return { erro: 'ids_invalidos' };
  }
  if (ocorrido_em != null && (typeof ocorrido_em !== 'string' || Number.isNaN(Date.parse(ocorrido_em)))) {
    return { erro: 'ocorrido_em_invalido' };
  }
  return {
    envelope: {
      evento_id,
      tipo,
      versao: typeof versao === 'number' ? versao : 1,
      origem: typeof origem === 'string' ? origem : null,
      ocorrido_em: (ocorrido_em as string | null | undefined) ?? null,
      ids: ids as Record<string, string>,
      dados: dados as Record<string, unknown>,
    },
  };
}

// -----------------------------------------------------------------------------
// Despachante
// -----------------------------------------------------------------------------
export interface EntregaReservada {
  evento_id: string;
  destino: string;
  tentativas: number;
  url: string;
  segredo_env: string;
  envelope: Envelope;
}

export interface FilaDeSaida {
  reservarLote(limite: number): Promise<EntregaReservada[]>;
  finalizar(evento_id: string, destino: string, ok: boolean, erro: string | null): Promise<string | null>;
}

export interface ResumoDespacho {
  entregues: number;
  falhas: number;
  mortos: number;
  detalhes: Array<{ evento_id: string; destino: string; status: string | null; erro?: string }>;
}

/**
 * Entrega um lote: POST assinado do envelope para a URL de cada destino.
 * 2xx = entregue; qualquer outra coisa (inclusive rede/timeout) volta para a fila.
 */
export async function despacharLote(opts: {
  fila: FilaDeSaida;
  segredoDe: (nomeEnv: string) => string | undefined;
  fetch?: typeof fetch;
  limite?: number;
  timeoutMs?: number;
  agoraMs?: () => number;
}): Promise<ResumoDespacho> {
  const enviar = opts.fetch ?? fetch;
  const lote = await opts.fila.reservarLote(opts.limite ?? 25);
  const resumo: ResumoDespacho = { entregues: 0, falhas: 0, mortos: 0, detalhes: [] };
  for (const e of lote) {
    let ok = false;
    let erro: string | null = null;
    const segredo = opts.segredoDe(e.segredo_env);
    if (!segredo) {
      erro = `sem_segredo:${e.segredo_env}`;
    } else {
      const corpo = JSON.stringify(e.envelope);
      try {
        const res = await enviar(e.url, {
          method: 'POST',
          headers: await cabecalhosAssinados(segredo, corpo, opts.agoraMs?.() ?? Date.now()),
          body: corpo,
          signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000),
        });
        ok = res.status >= 200 && res.status < 300;
        if (!ok) erro = `http_${res.status}`;
        await res.body?.cancel();
      } catch (falha) {
        erro = `rede:${(falha as Error)?.message ?? String(falha)}`;
      }
    }
    const status = await opts.fila.finalizar(e.evento_id, e.destino, ok, erro);
    if (ok) resumo.entregues++;
    else if (status === 'morto') resumo.mortos++;
    else resumo.falhas++;
    resumo.detalhes.push({ evento_id: e.evento_id, destino: e.destino, status, ...(erro ? { erro } : {}) });
  }
  return resumo;
}

function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Handler do despachante (chamado pelo cron com `x-cron-secret`). */
export function criarHandlerDespachante(opts: {
  segredoCron: string | undefined;
  fila: FilaDeSaida;
  segredoDe: (nomeEnv: string) => string | undefined;
  fetch?: typeof fetch;
  logErro?: (...args: unknown[]) => void;
}): (req: Request) => Promise<Response> {
  return async (req) => {
    if (req.method !== 'POST') return json({ erro: 'metodo_nao_permitido' }, 405);
    if (!opts.segredoCron) return json({ erro: 'sem_segredo' }, 500);
    if (!iguais(req.headers.get('x-cron-secret') ?? '', opts.segredoCron)) return json({ erro: 'nao_autorizado' }, 401);
    try {
      return json({ ok: true, ...(await despacharLote({ fila: opts.fila, segredoDe: opts.segredoDe, fetch: opts.fetch })) });
    } catch (erro) {
      (opts.logErro ?? console.error)('eventos-despachante: falha', erro);
      return json({ erro: 'falha_interna' }, 500);
    }
  };
}

// -----------------------------------------------------------------------------
// Recebedor genérico
// -----------------------------------------------------------------------------
export interface CaixaDeEntrada {
  /** true = novo; false = repetido. */
  receber(envelope: Envelope): Promise<boolean>;
}

export function criarHandlerRecebedor(opts: {
  segredos: string[];
  caixa: CaixaDeEntrada;
  agoraMs?: () => number;
  logErro?: (...args: unknown[]) => void;
}): (req: Request) => Promise<Response> {
  return async (req) => {
    const lido = await lerPostAssinado(req, opts.segredos, opts.agoraMs?.());
    if ('resposta' in lido) return lido.resposta;
    const r = lerEnvelope(lido.corpo);
    if ('erro' in r) return json({ erro: r.erro }, 400);
    try {
      const novo = await opts.caixa.receber(r.envelope);
      return json({ ok: true, repetido: !novo });
    } catch (erro) {
      (opts.logErro ?? console.error)('eventos-inbox: falha', r.envelope.evento_id, erro);
      return json({ erro: 'falha_ao_receber' }, 500);
    }
  };
}

// -----------------------------------------------------------------------------
// Sobre o supabase-js do sistema (service_role, só na edge)
// -----------------------------------------------------------------------------
export interface ErroRpc {
  message: string;
  code?: string;
}

export interface RespostaRpc<T = unknown> {
  data: T | null;
  error: ErroRpc | null;
}

export interface ClienteRpcEventos {
  rpc<T = unknown>(fn: string, args: Record<string, unknown>): PromiseLike<RespostaRpc<T>>;
}

export function criarFilaSupabase(cliente: ClienteRpcEventos): FilaDeSaida {
  return {
    async reservarLote(limite) {
      const { data, error } = await cliente.rpc<EntregaReservada[]>('eventos_reservar_lote', { p_limite: limite });
      if (error) throw error;
      return (data ?? []) as EntregaReservada[];
    },
    async finalizar(evento_id, destino, ok, erro) {
      const { data, error } = await cliente.rpc<string>('eventos_finalizar', {
        p_evento_id: evento_id, p_destino: destino, p_ok: ok, p_erro: erro,
      });
      if (error) throw error;
      return (data ?? null) as string | null;
    },
  };
}

export function criarCaixaSupabase(cliente: ClienteRpcEventos): CaixaDeEntrada {
  return {
    async receber(e) {
      const { data, error } = await cliente.rpc<boolean>('eventos_receber', {
        p_evento_id: e.evento_id, p_tipo: e.tipo, p_origem: e.origem,
        p_ocorrido_em: e.ocorrido_em ?? null, p_ids: e.ids, p_dados: e.dados,
      });
      if (error) throw error;
      return data === true;
    },
  };
}
