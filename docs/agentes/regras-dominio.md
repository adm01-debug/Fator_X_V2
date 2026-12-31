# Regras de domínio que o código não deixa óbvio — referência para agentes

Ler quando mexer em RBAC/permissões, guardrails, rate limit, i18n ou em tela que mostra número.
Resumo no `AGENTS.md`.

## RBAC

- O código declara 5 papéis (`RoleKey`) e 44 permissões (`PermissionKey`) em `src/services/rbacService.ts`; o hook é
  `src/hooks/useRBAC.ts`. Produção (27/12/2026) tem 6 linhas em `roles` e 39 em `permissions`, e os nomes não batem
  por inteiro: o banco tem `editor` e `viewer` e não tem `agent_viewer`.
- `can()` tem um atalho: `if (state.role === 'workspace_admin') return true` (`useRBAC.ts:103`) — admin ignora
  a lista de permissões. Qualquer discussão de permissão fina precisa levar isso em conta.
- RBAC é **client-side** (ADR 005): é UX, não autorização. A autorização de verdade é RLS no banco + checagem
  dentro da edge function. Nunca apresente controle de tela como controle de acesso.
- `user_roles` estava sem RLS e com escrita para `anon` em agosto de 2026 — combinado com o atalho acima, era
  escalação direta a admin. Fechado (`ESTADO-ATUAL.md` §4). Mexer em papel/permissão sem olhar RLS é furo.

## Dados e autenticação (ver também `docs/agentes/banco.md`)

- Dois clients: `client.ts` só auth, `externalClient.ts` todo o acesso a dado. RLS no segundo depende de
  `syncExternalAuth(session.access_token)` ser chamado a cada troca de sessão no `AuthContext`.
- Serviço novo que precisa de dado → use `supabaseExternal`, não `supabase`. Usar o client de auth para
  `from()` funciona em dev (fallback) e quebra quando as duas URLs divergirem.

## Cadastro de empresa, contato e pessoa — quem é a fonte

Decisão do dono (dez/2026): **o Fator X não é dono do cadastro**. Cliente, fornecedor, transportadora e
colaborador têm uma fonte por sistema, e o Fator X **espelha** o que precisar — nunca cria cadastro próprio.

| Entidade                                  | Fonte                     | O que vem de lá                                                                            |
| ----------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------ |
| Cliente (empresa + contatos)              | `Singu_V2`                | `companies` + `customers` + `contacts`                                                     |
| Fornecedor (empresa + contatos)           | `Singu_V2`                | `companies` + `suppliers` + `contacts`                                                     |
| Transportadora (empresa + contatos)       | `Singu_V2`                | `companies` + `carriers` + `contacts`                                                      |
| Colaborador da Promo e cargo              | `Departamento_Pessoal_V3` | ficha do colaborador + cargo                                                               |
| Produto e como ele pode ser personalizado | `Promo_Gifts_V4`          | `products`, `product_variants`, `personalization_techniques`, `product_*_locations`, preço |

No Singu a empresa é uma linha em `companies` e o papel (`customers`/`suppliers`/`carriers`) é uma tabela
satélite que aponta para ela por `company_id` (`carriers_company_id_key` é UNIQUE). O contato é
`contacts`, ligado por `company_id` + `company_id` da satélite. Uma mesma empresa pode ser cliente **e**
fornecedor — são linhas separadas nas satélites. `clients` no Singu são os clientes avulsos, não o
cliente empresa.

Os totais da aba Fatos do Super Cérebro (clientes, fornecedores e transportadoras ativos) e as regras
de `config_regras_negocio` vêm da RPC `fator_x_resumo_institucional` do Singu, chamada pelo
`datahub-query` (`list_entities` e `read_config`) com a chave anon. Ela devolve só números e uma lista
fixa de 18 chaves, sem abrir o cadastro. Regra de "ativo": cliente = `customers.cliente_ativado AND
ja_comprou` (a do card "Clientes ativos" da Clientes 360) com `deleted_at IS NULL` em `customers` e
`companies`; fornecedor/transportadora = `companies.is_supplier`/`is_carrier` com `status = 'ativo'` e
`deleted_at IS NULL`.

No `Promo_Gifts_V4` (projeto Supabase `doufsxqlfjyuvxuezpln` — o mesmo `SUPABASE - GESTÃO DE PRODUTOS`)
fica o catálogo: `products` é o produto, `product_variants` a cor/SKU vendável, e **como o produto pode ser
personalizado** está em `personalization_techniques` (a técnica: silk, bordado, laser, hot stamping…),
`product_personalization_areas` / `product_print_areas` (onde cabe gravação), `product_component_locations`
e `product_customization_prices` / `product_technique_pricing_tiers` (quanto custa por técnica/local).
Regra de negócio: **técnica que não está mapeada para o produto não é oferta válida** — o Fator X não inventa
combinação de produto + técnica, só lê o que o catálogo declara.

O espelho é o mesmo padrão já usado com o Bitrix24 em `crm_*`: modelo local com `external_ref` apontando para
a chave da fonte, alimentado por rotina (`_shared/crmNormalize.ts`, `crm-enrich`), e leitura pelo app. O que
o Fator X acrescenta (`icp_score`, `enrichment_json`, deal, atividade) é **local** e não volta para a fonte.

**Nunca**:

- criar `clientes`/`fornecedores`/`transportadoras`/`colaboradores`/`produtos` como tabela de cadastro no Fator X;
- editar dado de cadastro diretamente no espelho — o dado é da fonte, a próxima sincronização sobrescreve;
- deduzir que `crm_companies` é cadastro próprio: o comentário em `src/services/crmService.ts:1-8` diz
  "modelo canônico próprio", mas no negócio ele é espelho de Bitrix24 **e** de Singu;
- duplicar catálogo de produto (nome, cor, técnica, preço de personalização) dentro do Fator X — o
  `doufsxqlfjyuvxuezpln` é a fonte, e `SUPABASE - GESTÃO DE PRODUTOS` é **só leitura** a partir daqui.

Se o dado ainda não estiver no espelho, a resposta é "sincronizar a fonte", não "criar aqui".

## Guardrails e rate limit (edge)

- `supabase/functions/guardrails-engine/index.ts`: 4 camadas (`input`, `dialog`, `output`, `runtime`) e 4
  rails (prompt injection, PII, toxicidade, vazamento de segredo), cada um devolvendo
  `action: allow | warn | block` + confiança. Falham em aberto: erro no guardrail libera a chamada.
- `supabase/functions/_shared/rate-limiter.ts` → `RATE_LIMITS`: `standard` 30/min, `llm` 15/min, `heavy` 5/min,
  `auth` 10/5min, `webhook` 60/min, `datahub` 20/min, `oracle` 3/min, mais `light` e `moderate` (criados
  depois porque 8 functions já usavam nomes inexistentes e o acesso resolvia `undefined` → TypeError no
  primeiro request). Preset novo entra **nesse objeto**, nunca inline na function.
- Toda edge nova: CORS da allowlist compartilhada (`_shared/cors.ts`), preset de rate limit, e checagem de
  identidade própria se usar `SERVICE_ROLE_KEY` — não confie só no `verify_jwt` da plataforma.

## Telas que mostram número

Regra: **se a tela exibe métrica, a métrica vem de query real ou a tela mostra estado vazio.** Nunca
`Math.random()`, nunca array hardcoded com badge "Live".

Os três casos que a auditoria de agosto registrou (`ESTADO-ATUAL.md` §5) **já foram corrigidos**. Ficam
aqui como histórico do defeito, não como estado atual — e não pelas linhas antigas, que não existem mais:

- `PromptExperimentsPage`: o botão "Simular 50 runs" gravava 50 execuções com `Math.random()` em
  `prompt_experiment_runs`. Hoje usa a RPC `assign_variant` e **não grava métrica nenhuma**
  (`src/pages/PromptExperimentsPage.tsx:282-285` guarda o registro).
- `RealtimeVectorCharts`: a série `latencyData` hardcoded com badge "Live" saiu; as séries vêm de
  `useQuery` com `refetchInterval`.
- `IngestionLogsPanel`: o `mockLogs` e o rodapé "Pipeline Health · 99.8% Nominal" saíram; lê
  `document_ingestion_events` e assina os novos (`src/components/knowledge/IngestionLogsPanel.tsx:1-22`
  guarda o registro).

O que continua valendo: onde está certo, está certo — e **não** reintroduzir número literal em tela nova.

## i18n

`src/i18n/` com `I18nProvider.tsx` + `translations.ts`, pt-BR e en-US. Texto novo de UI entra nas duas
tabelas; não deixe string solta no componente.

## Design system (gate de CI)

As regras `nexus-design/no-hardcoded-colors`, `no-adhoc-typography` e `no-adhoc-shadows`
(`eslint-plugins/nexus-design.js`) são **erro** e o CI reprova com zero tolerância, junto com
`@typescript-eslint/no-explicit-any`. Cor, tipografia e sombra vêm de token (`tailwind.config.ts`,
`src/index.css`), nunca de valor literal no componente.
