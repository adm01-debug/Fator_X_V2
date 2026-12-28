/**
 * Kit de eventos (RB-004): despachante assinado da outbox e recebedor genérico.
 *
 * Envelope único: { evento_id, tipo, versao, origem, ocorrido_em, ids, dados }.
 * `ids` são os identificadores universais da Parte 2.5 (`champions_pedido_id`,
 * `supply_pedido_compra_id`, ...). Toda entrega sai assinada (assinatura.ts) e
 * todo recebedor recusa evento sem assinatura válida.
 */
import { cabecalhosAssinados } from './assinatura.ts';
import { json, lerPostAssinado } from './http.ts';
import { EventosInboxContracts } from '../contracts.ts';
import {
  buildValidationErrorBody,
  sanitizeValidationFields,
  type ValidationFieldIssue,
} from '../cors.ts';
import { formatZodErrors } from '../validation.ts';

export interface Envelope {
  evento_id: string;
  tipo: string;
  versao?: number;
  origem: string | null;
  ocorrido_em?: string | null;
  ids: Record<string, string>;
  dados: Record<string, unknown>;
}

/**
 * Valida o corpo recebido e devolve o envelope, ou os campos recusados.
 *
 * Era uma bateria de `typeof`/regex que devolvia só o PRIMEIRO motivo
 * (`'evento_id_invalido'`) e virava um 400 `{ erro }` sem `fields` nem CORS —
 * fora do contrato 422 que as outras edges falam. As regras são as mesmas,
 * agora declaradas em `EventosInboxContracts` (`_shared/contracts.ts`), que
 * lista TODOS os campos recusados de uma vez e aceita `x-api-version`.
 */
export function lerEnvelope(
  corpo: Record<string, unknown>,
  versaoContrato: 'v1' | 'v2' = 'v1',
): { envelope: Envelope } | { erro: string; fields: ValidationFieldIssue[] } {
  const r = EventosInboxContracts[versaoContrato].safeParse(corpo);
  if (!r.success) {
    const fields = formatZodErrors(r.error);
    // Deriva do campo JÁ saneado: o caminho cru do Zod inclui a chave vinda do
    // payload (`ids` é z.record), e `erro` vai no MESMO corpo que `fields[]`.
    // Montar daqui fazia o `erro` entregar a chave que o `(invalid)` esconde.
    const saneado = sanitizeValidationFields(fields);
    return { erro: `${saneado[0]?.field ?? '(root)'}_invalido`, fields };
  }
  const d = r.data as Record<string, unknown>;
  return {
    envelope: {
      evento_id: d.evento_id as string,
      tipo: d.tipo as string,
      versao: typeof d.versao === 'number' ? d.versao : 1,
      origem: typeof d.origem === 'string' ? d.origem : null,
      ocorrido_em: (d.ocorrido_em as string | null | undefined) ?? null,
      ids: (d.ids ?? {}) as Record<string, string>,
      dados: (d.dados ?? {}) as Record<string, unknown>,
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
  finalizar(
    evento_id: string,
    destino: string,
    ok: boolean,
    erro: string | null,
  ): Promise<string | null>;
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
    resumo.detalhes.push({
      evento_id: e.evento_id,
      destino: e.destino,
      status,
      ...(erro ? { erro } : {}),
    });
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
    if (!iguais(req.headers.get('x-cron-secret') ?? '', opts.segredoCron))
      return json({ erro: 'nao_autorizado' }, 401);
    try {
      return json({
        ok: true,
        ...(await despacharLote({ fila: opts.fila, segredoDe: opts.segredoDe, fetch: opts.fetch })),
      });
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
    const versao = req.headers.get('x-api-version') === 'v2' ? 'v2' : 'v1';
    const r = lerEnvelope(lido.corpo, versao);
    if ('erro' in r) {
      // 422 canônico (mesmo corpo do `parseBody`), mantendo `erro` para quem já
      // lê esse campo hoje. 400 -> 422 não muda o comportamento do remetente:
      // `despacharLote` só considera entregue o 2xx (eventos.ts, `ok = 2xx`).
      return json({ ...buildValidationErrorBody(r.fields), erro: r.erro }, 422);
    }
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
      const { data, error } = await cliente.rpc<EntregaReservada[]>('eventos_reservar_lote', {
        p_limite: limite,
      });
      if (error) throw error;
      return (data ?? []) as EntregaReservada[];
    },
    async finalizar(evento_id, destino, ok, erro) {
      const { data, error } = await cliente.rpc<string>('eventos_finalizar', {
        p_evento_id: evento_id,
        p_destino: destino,
        p_ok: ok,
        p_erro: erro,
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
        p_evento_id: e.evento_id,
        p_tipo: e.tipo,
        p_origem: e.origem,
        p_ocorrido_em: e.ocorrido_em ?? null,
        p_ids: e.ids,
        p_dados: e.dados,
      });
      if (error) throw error;
      return data === true;
    },
  };
}
