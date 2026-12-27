/**
 * Gera docs/api/openapi.yaml a partir das edges publicadas e de `_shared/contracts.ts`, que é de onde
 * a própria edge valida o corpo (`parseBody`). Assim a especificação não tem como divergir do que é
 * aceito: mudou o contrato, regenera; a CI reprova o arquivo defasado.
 *
 * Uso: npm run openapi:generate
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import ts from 'typescript';
import { z } from 'zod';

type Json = Record<string, unknown>;

const FUNCTIONS_DIR = join(process.cwd(), 'supabase/functions');
const OUTPUT_FILE = join(process.cwd(), 'docs/api/openapi.yaml');

/**
 * `contracts.ts` é Deno e só importa o `z` do barril das edges; aqui ele roda com o `z` do projeto.
 * `Contratos[versao]` é o schema.
 */
function lerContratos(): Record<string, Record<string, z.ZodType>> {
  const fonte = readFileSync(join(FUNCTIONS_DIR, '_shared/contracts.ts'), 'utf8').replace(
    /^import \{ z \} from '\.\/mod\.ts';$/m,
    '',
  );
  if (/^import /m.test(fonte))
    throw new Error('contracts.ts ganhou outro import: ajuste o gerador');
  const { outputText } = ts.transpileModule(fonte, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function('z', 'exports', outputText)(z, exports);
  return exports;
}

/** Contrato e versão padrão que a edge passa ao `parseBody`. */
function contratoDaEdge(fonte: string): { nome: string; padrao: string } | null {
  const uso = /parseBody\(\s*req,\s*([A-Za-z0-9]+Contracts)\b/.exec(fonte);
  if (!uso) return null;
  const opcoes = fonte.slice(uso.index, uso.index + 300);
  return { nome: uso[1], padrao: /defaultVersion:\s*'(v\d+)'/.exec(opcoes)?.[1] ?? 'v1' };
}

function esquema(schema: z.ZodType): Json {
  // `any`: transformações e refinamentos não têm forma em JSON Schema; o campo sai sem restrição.
  const json = z.toJSONSchema(schema, {
    target: 'openapi-3.0',
    io: 'input',
    unrepresentable: 'any',
  });
  const { $schema: _versao, ...resto } = json as Json;
  return resto;
}

/** Rotas GET que as edges atendem além do POST. */
const ROTAS_GET: Array<{ rota: string; resumo: string; tipo: string; params?: Json[] }> = [
  {
    rota: '/a2a-server/.well-known/agent-card.json',
    resumo: 'Cartão do agente (descoberta A2A)',
    tipo: 'application/json',
    params: [{ name: 'agent_id', in: 'query', schema: { type: 'string', format: 'uuid' } }],
  },
  {
    rota: '/widget-proxy/widget/{agentId}.js',
    resumo: 'Script do widget de chat para o site do cliente',
    tipo: 'application/javascript',
    params: [
      {
        name: 'agentId',
        in: 'path',
        required: true,
        schema: { type: 'string', format: 'uuid' },
      },
    ],
  },
  {
    rota: '/whatsapp-webhook',
    resumo: 'Verificação do webhook pela Meta',
    tipo: 'text/plain',
    params: [
      { name: 'hub.mode', in: 'query', schema: { type: 'string' } },
      { name: 'hub.verify_token', in: 'query', schema: { type: 'string' } },
      { name: 'hub.challenge', in: 'query', schema: { type: 'string' } },
    ],
  },
];

const erro = (description: string) => ({
  description,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
});

function postDaEdge(nome: string, contratos: ReturnType<typeof lerContratos>): Json {
  const arquivo = join(FUNCTIONS_DIR, nome, 'index.ts');
  const fonte = existsSync(arquivo) ? readFileSync(arquivo, 'utf8') : '';
  const uso = contratoDaEdge(fonte);
  const versoes = uso ? contratos[uso.nome] : undefined;
  if (uso && !versoes?.[uso.padrao])
    throw new Error(`${nome}: ${uso.nome}.${uso.padrao} não existe`);

  const post: Json = {
    summary: nome
      .split('-')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' '),
    description: uso
      ? `Corpo validado por ${uso.nome} (_shared/contracts.ts), versão padrão ${uso.padrao}.`
      : /parseBody\(/.test(fonte)
        ? `Corpo validado por schema próprio, em supabase/functions/${nome}/index.ts.`
        : 'Sem contrato de corpo.',
  };
  if (uso && versoes) {
    if (Object.keys(versoes).length > 1) {
      post.parameters = [
        {
          name: 'x-api-version',
          in: 'header',
          schema: { type: 'string', enum: Object.keys(versoes), default: uso.padrao },
        },
      ];
    }
    const schema = esquema(versoes[uso.padrao]);
    post.requestBody = {
      required: versoes[uso.padrao].safeParse({}).success ? false : true,
      content: { 'application/json': { schema } },
    };
  } else if (/parseBody\(/.test(fonte)) {
    post.requestBody = { content: { 'application/json': { schema: { type: 'object' } } } };
  }
  post.responses = {
    '200': { description: 'Successful execution' },
    '401': erro('Unauthorized'),
    ...(post.requestBody
      ? {
          '422': {
            description: 'Corpo fora do contrato; `fields` diz quais campos',
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/ValidationError' } },
            },
          },
        }
      : {}),
    '429': erro('Rate limit exceeded'),
    '500': erro('Internal server error'),
  };
  return post;
}

/** YAML de objeto simples: textos sempre entre aspas (JSON), que todo leitor de YAML entende. */
function yaml(valor: unknown, nivel = 0): string {
  const recuo = '  '.repeat(nivel);
  const vazio = (v: unknown) => typeof v === 'object' && v !== null && Object.keys(v).length === 0;
  const folha = (v: unknown) => v === null || typeof v !== 'object' || vazio(v);
  if (folha(valor)) return JSON.stringify(valor);
  if (Array.isArray(valor)) {
    return valor
      .map((v) =>
        folha(v) ? `${recuo}- ${JSON.stringify(v)}` : `${recuo}- ${yaml(v, nivel + 1).trimStart()}`,
      )
      .join('\n');
  }
  return Object.entries(valor as Json)
    .filter(([, v]) => v !== undefined)
    .map(([chave, v]) => {
      const nome = /^[A-Za-z_/.][A-Za-z0-9_/.-]*$/.test(chave) ? chave : JSON.stringify(chave);
      return folha(v)
        ? `${recuo}${nome}: ${JSON.stringify(v)}`
        : `${recuo}${nome}:\n${yaml(v, nivel + 1)}`;
    })
    .join('\n');
}

function generateOpenAPI() {
  const functions = readdirSync(FUNCTIONS_DIR)
    .filter((f) => !f.startsWith('_') && !f.includes('.'))
    .sort();
  const contratos = lerContratos();

  const paths: Json = {};
  for (const nome of functions) paths[`/${nome}`] = { post: postDaEdge(nome, contratos) };
  for (const { rota, resumo, tipo, params } of ROTAS_GET) {
    paths[rota] = {
      ...(paths[rota] as Json | undefined),
      get: {
        summary: resumo,
        security: [],
        ...(params ? { parameters: params } : {}),
        responses: {
          '200': { description: 'OK', content: { [tipo]: { schema: {} } } },
          '429': erro('Rate limit exceeded'),
        },
      },
    };
  }

  const spec = {
    openapi: '3.0.0',
    info: {
      title: 'Nexus Agents Studio API',
      description: `API documentation for the ${functions.length} Edge Functions of the Nexus platform.`,
      version: '1.0.0',
    },
    servers: [
      {
        url: 'https://qdlnzopxrlsoljcrcmzv.supabase.co/functions/v1',
        description: 'Production Edge Functions',
      },
    ],
    security: [{ bearerAuth: [] }],
    paths,
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      schemas: {
        Error: {
          type: 'object',
          required: ['error'],
          properties: { error: { type: 'string' }, code: { type: 'string' } },
        },
        ValidationError: {
          type: 'object',
          required: ['error', 'code', 'fields'],
          properties: {
            error: { type: 'string' },
            code: { type: 'string', example: 'VALIDATION_ERROR' },
            message: { type: 'string' },
            fields: {
              type: 'array',
              items: {
                type: 'object',
                required: ['field', 'message'],
                properties: {
                  field: { type: 'string' },
                  message: { type: 'string' },
                  code: { type: 'string' },
                },
              },
            },
          },
        },
      },
    },
  };

  writeFileSync(
    OUTPUT_FILE,
    `# ARQUIVO GERADO por scripts/generate-openapi.ts (npm run openapi:generate). Não editar.\n${yaml(spec)}\n`,
  );
  console.log(`Generated OpenAPI spec for ${functions.length} functions at ${OUTPUT_FILE}`);
}

generateOpenAPI();
