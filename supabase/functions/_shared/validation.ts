import { z, type ZodSchema, type ZodError } from 'https://esm.sh/zod@4.6.6';
import {
  errorResponse,
  validationErrorResponse,
  UNSUPPORTED_VERSION_CODE,
  INVALID_BODY_CODE,
  BODY_TOO_LARGE_CODE,
  type ValidationFieldIssue,
} from './cors.ts';
import {
  CHAVE_DESCONTINUADAS,
  descontinuadasDoContrato,
  marcarDescontinuada,
  type MapaDescontinuadas,
} from './deprecation.ts';

// Max request body size (10MB)
const MAX_BODY_SIZE = 10 * 1024 * 1024;

export interface ParseSuccess<T> {
  data: T;
  rawBody?: string;
  error: null;
  version: string;
}

export interface ParseFailure {
  data: null;
  rawBody?: string;
  error: Response;
  version: string;
}

export type ParseResult<T> = ParseSuccess<T> | ParseFailure;

/**
 * P2-04: Check Content-Length before parsing body.
 *
 * Etapa 112 do `docs/qa/04-PLANO.md` (SEC-07). Esta checagem olha o que o cliente
 * DECLARA, e por isso continua sendo a primeira de duas: ela e barata e rejeita antes
 * de ler. Quem mede o que foi recebido e `parseBody`, abaixo.
 *
 * `parseInt` nao era validado: `content-length: abc` da `NaN`, e `NaN > MAX` e
 * `false` — passava. `Number.isFinite` fecha isso.
 */
function checkBodySize(req: Request): Response | null {
  const contentLength = req.headers.get('content-length');
  if (contentLength) {
    const declarado = Number(contentLength);
    if (Number.isFinite(declarado) && declarado > MAX_BODY_SIZE) {
      return errorResponse(
        req,
        `Request body too large (max ${MAX_BODY_SIZE / 1024 / 1024}MB)`,
        413,
      );
    }
  }
  return null;
}

/**
 * Tamanho real do corpo, em BYTES.
 *
 * Etapa 112 (SEC-07). O limite era comparado com `rawBody.length`, que conta unidades
 * UTF-16, nao bytes: um corpo de acentuacao ou emoji tem mais bytes que unidades, e o
 * limite ficava frouxo em ate 3x — 10 MB declarados aceitavam quase 30 MB de verdade.
 *
 * Medir em bytes custa uma copia do corpo, entao so medimos quando pode importar:
 * em UTF-8, cada unidade UTF-16 vira no maximo 3 bytes (par surrogado vira 4 bytes
 * para 2 unidades, ou seja 2 bytes por unidade). Logo `bytes <= 3 * length`: abaixo de
 * `MAX/3` unidades nao ha como passar do limite, e nao vale alocar. E `bytes >= length`
 * sempre, entao acima de `MAX` unidades ja esta grande demais, sem precisar medir.
 */
function excedeLimiteEmBytes(rawBody: string): boolean {
  if (rawBody.length > MAX_BODY_SIZE) return true;
  if (rawBody.length <= MAX_BODY_SIZE / 3) return false;
  return new TextEncoder().encode(rawBody).byteLength > MAX_BODY_SIZE;
}

/**
 * Parse and validate request body with size guard and versioning.
 * Returns raw body string for HMAC validation if needed.
 */
export async function parseBody<T>(
  req: Request,
  // O objeto de contrato carrega, ao lado de `v1`/`v2`, a chave
  // `__descontinuadas` (aviso RFC 9745/8594). Ela nao e schema: `parseBody`
  // a ignora na resolucao da versao e so a le em `descontinuadasDoContrato`.
  schema: ZodSchema<T> | { [versao: string]: ZodSchema<T> | MapaDescontinuadas | undefined },
  options: {
    returnRawBody?: boolean;
    defaultVersion?: string;
    /** Cabeçalhos das respostas de erro, para quem não usa o CORS padrão. */
    errorHeaders?: Record<string, string>;
    /**
     * Corpo vazio vira `{}` em vez de 400 `Invalid request body`. Só para
     * endpoint cujo corpo é opcional por desenho (ex.: `rag-embed-backfill`
     * invocado por cron sem corpo). Com isso o payload incompleto cai no 422 do
     * schema, com os campos faltantes listados, em vez de um 400 opaco.
     */
    allowEmptyBody?: boolean;
  } = {},
): Promise<ParseResult<T>> {
  const version = req.headers.get('x-api-version') || options.defaultVersion || 'v1';

  // Resolve schema based on version if it's a record
  let activeSchema: ZodSchema<T>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
  if ('safeParse' in (schema as any)) {
    activeSchema = schema as ZodSchema<T>;
  } else {
    const registry = schema as Record<string, ZodSchema<T>>;
    // `registry[version]` sozinho cai no protótipo: `x-api-version: constructor`
    // (ou toString/valueOf/hasOwnProperty) devolve uma função, que é truthy, e o
    // `safeParse` adiante estoura TypeError fora do try — a edge respondia 500 a
    // um header que qualquer um envia. Exige chave própria E que ela seja schema.
    const propria =
      Object.prototype.hasOwnProperty.call(registry, version) &&
      typeof (registry[version] as { safeParse?: unknown } | undefined)?.safeParse === 'function';
    activeSchema = propria ? registry[version] : (undefined as unknown as ZodSchema<T>);
    // Versao resolvida e descontinuada: marca o aviso para os cabecalhos da
    // resposta. Nao altera a validacao ? compatibilidade retroativa intacta.
    if (propria) {
      const descontinuadas = descontinuadasDoContrato(registry);
      const aviso = descontinuadas
        ? Object.prototype.hasOwnProperty.call(descontinuadas, version)
          ? descontinuadas[version]
          : undefined
        : undefined;
      if (aviso) marcarDescontinuada(req, version, aviso);
    }
    if (!propria) {
      // Mesmo envelope do 422, com código próprio: o chamador precisa distinguir
      // "versão que não existe" de "payload inválido", e antes recebia um corpo
      // apagado em produção (`errorResponse` zera 4xx lá).
      return {
        data: null,
        version,
        error: validationErrorResponse(
          req,
          [
            {
              field: 'x-api-version',
              message: 'Unsupported contract version',
              code: 'invalid_value',
            },
          ],
          { status: 400, code: UNSUPPORTED_VERSION_CODE, headers: options.errorHeaders },
        ),
      };
    }
  }

  // P2-04: Size guard
  const sizeError = checkBodySize(req);
  if (sizeError) return { data: null, version, error: sizeError };

  let rawBody: string;
  let raw: unknown;
  const contentType = req.headers.get('content-type') || '';

  try {
    rawBody = await req.text();
    // Mede o que foi RECEBIDO, em bytes. O header acima pode nao existir
    // (`Transfer-Encoding: chunked`) ou ser mentira.
    if (excedeLimiteEmBytes(rawBody)) {
      return {
        data: null,
        version,
        error: validationErrorResponse(
          req,
          [
            {
              field: '(body)',
              message: `Request body too large (max ${MAX_BODY_SIZE / 1024 / 1024}MB)`,
              code: 'too_big',
            },
          ],
          { status: 413, code: BODY_TOO_LARGE_CODE, headers: options.errorHeaders },
        ),
      };
    }

    if (contentType.includes('application/x-www-form-urlencoded')) {
      const params = new URLSearchParams(rawBody);
      const obj: Record<string, string> = {};
      for (const [k, v] of params.entries()) obj[k] = v;
      raw = obj;
    } else if (options.allowEmptyBody && rawBody.trim() === '') {
      raw = {};
    } else {
      raw = JSON.parse(rawBody);
    }
  } catch {
    return {
      data: null,
      version,
      error: validationErrorResponse(
        req,
        [{ field: '(body)', message: 'Invalid request body', code: 'invalid_format' }],
        { status: 400, code: INVALID_BODY_CODE, headers: options.errorHeaders },
      ),
    };
  }

  const result = activeSchema.safeParse(raw);

  if (!result.success) {
    const issues = formatZodErrors(result.error);
    return {
      data: null,
      version,
      rawBody: options.returnRawBody ? rawBody : undefined,
      error: validationErrorResponse(req, issues, { headers: options.errorHeaders }),
    };
  }

  return {
    data: result.data,
    version,
    rawBody: options.returnRawBody ? rawBody : undefined,
    error: null,
  };
}

/**
 * Parse raw body without JSON parsing (for webhook HMAC validation).
 */
export async function getRawBody(req: Request): Promise<{ body: string; error: Response | null }> {
  const sizeError = checkBodySize(req);
  if (sizeError) return { body: '', error: sizeError };

  try {
    const body = await req.text();
    if (body.length > MAX_BODY_SIZE) {
      return { body: '', error: errorResponse(req, 'Request body too large', 413) };
    }
    return { body, error: null };
  } catch {
    return { body: '', error: errorResponse(req, 'Failed to read request body', 400) };
  }
}

export function formatZodErrors(error: ZodError): ValidationFieldIssue[] {
  return achatarIssues(error.issues as ReadonlyArray<IssueComUniao>, []);
}

/**
 * Issue do Zod, com o campo que só o `invalid_union` traz.
 *
 * Num `z.union([...])` o Zod devolve UMA issue de caminho vazio ('Invalid input') e
 * esconde o motivo real em `errors`: um array de issues por opção da união, cada uma
 * com o caminho relativo à união. Sem abrir isso, `fields[]` sai com `(root)` e o
 * cliente não descobre qual campo falhou — que é justamente o que o envelope 422
 * existe para dizer. Medido com zod 4.6.6: `{ code: 'invalid_union', path: [],
 * errors: [[{ path: ['skill_id'], ... }], [{ path: ['name'], ... }]] }`.
 */
interface IssueComUniao {
  readonly code: string;
  readonly path: ReadonlyArray<string | number | symbol>;
  readonly message: string;
  readonly errors?: ReadonlyArray<ReadonlyArray<IssueComUniao>>;
}

function achatarIssues(
  issues: ReadonlyArray<IssueComUniao>,
  prefixo: ReadonlyArray<string | number | symbol>,
): ValidationFieldIssue[] {
  const saida: ValidationFieldIssue[] = [];
  for (const issue of issues) {
    const caminho = [...prefixo, ...issue.path];
    if (issue.errors && issue.errors.length > 0) {
      for (const ramo of issue.errors) saida.push(...achatarIssues(ramo, caminho));
      continue;
    }
    saida.push({
      field: caminho.map(String).join('.') || '(root)',
      message: issue.message,
      code: issue.code,
    });
  }
  return saida;
}

// P2-03: String length limits
const MAX_SHORT_STRING = 500;
const MAX_MEDIUM_STRING = 5000;
const MAX_LONG_STRING = 50000;
const MAX_MESSAGE_CONTENT = 100000;

export const CommonSchemas = {
  uuid: z.string().uuid(),

  // P2-03: All strings have max length
  nonEmpty: z.string().min(1).max(MAX_SHORT_STRING).trim(),
  shortString: z.string().max(MAX_SHORT_STRING),
  mediumString: z.string().max(MAX_MEDIUM_STRING),
  longString: z.string().max(MAX_LONG_STRING),

  pagination: z.object({
    page: z.number().int().min(1).max(10000).default(1),
    limit: z.number().int().min(1).max(100).default(20),
  }),

  sort: z
    .object({
      field: z.string().min(1).max(100),
      direction: z.enum(['asc', 'desc']).default('desc'),
    })
    .optional(),

  dateRange: z
    .object({
      from: z.string().datetime().optional(),
      to: z.string().datetime().optional(),
    })
    .optional(),

  agentId: z.string().uuid().describe('Agent configuration ID'),
  workspaceId: z.string().uuid().describe('Workspace ID'),
  sessionId: z.string().uuid().optional().describe('Session ID'),

  // P2-03: Model name limited
  model: z.string().min(1).max(200).describe('LLM model identifier'),
  temperature: z.number().min(0).max(2).default(0.7),
  maxTokens: z.number().int().min(1).max(200000).default(4096),

  // P2-03: Message content has explicit max
  messages: z
    .array(
      z.object({
        role: z.enum(['system', 'user', 'assistant', 'tool']),
        content: z.string().min(1).max(MAX_MESSAGE_CONTENT),
        name: z.string().max(100).optional(),
        tool_call_id: z.string().max(100).optional(),
      }),
    )
    .min(1)
    .max(100),

  knowledgeQuery: z.object({
    query: z.string().min(1).max(2000),
    collection_ids: z.array(z.string().uuid()).max(20).optional(),
    top_k: z.number().int().min(1).max(50).default(10),
    threshold: z.number().min(0).max(1).default(0.7),
  }),

  memoryType: z.enum(['short_term', 'episodic', 'semantic', 'user_profile', 'team', 'external']),

  // Webhook event
  webhookEvent: z.object({
    event_type: z.string().min(1).max(100),
    payload: z.record(z.string(), z.unknown()).optional(),
    timestamp: z.string().datetime().optional(),
  }),
} as const;

export { z };
// Reexportado para quem precisa tipar um registry de contratos sem importar o
// zod por URL — `scripts/ci/check-edge-zod-pin.mjs` exige o pin único do barril.
export type { ZodSchema };
export { MAX_BODY_SIZE, MAX_SHORT_STRING, MAX_MEDIUM_STRING, MAX_LONG_STRING };
