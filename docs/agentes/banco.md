# Banco de dados — referência para agentes

Ler quando for rodar SQL, criar/aplicar migration, montar Postgres local, mexer em RLS ou conferir drift.
Resumo das regras no `AGENTS.md`; aqui está o detalhe. Errar o banco aqui já custou retrabalho real — este
repo tem histórico de migration registrada sem ter sido executada e de três project IDs circulando no código.

## Onde se trabalha

| Situação                                         | Banco                             | Como                                                                      |
| ------------------------------------------------ | --------------------------------- | ------------------------------------------------------------------------- |
| Diagnóstico                                      | **produção, só leitura**          | `SELECT` por MCP do projeto oficial; nunca escrita para "testar"          |
| Migration nova                                   | arquivo em `supabase/migrations/` | PR → merge → apply no projeto oficial → `node scripts/db-drift-check.mjs` |
| Teste de comportamento de banco                  | **Postgres descartável**          | nunca no projeto oficial                                                  |
| Migration destrutiva, segredos, rotação de chave | **só com o dono**                 | —                                                                         |

## Projeto OFICIAL

`qdlnzopxrlsoljcrcmzv` — `supabase/config.toml:1`, `.env.example:10-12`.

**Atenção ao MCP que carregou.** Em sessões de nuvem costumam estar disponíveis MCPs de Supabase de **outros**
sistemas. Verifique com `get_project_url` antes de qualquer `execute_sql`:

| MCP                             | Projeto                | Papel aqui                                     |
| ------------------------------- | ---------------------- | ---------------------------------------------- |
| `SUPABASE - GESTÃO DE CLIENTES` | `pgxfvjmuubtbowutlide` | CRM de outro sistema — **só leitura**          |
| `SUPABASE - GESTÃO DE PRODUTOS` | `doufsxqlfjyuvxuezpln` | Catálogo de outro sistema — **só leitura**     |
| `SUPABASE - ZAPP WEB V2 - MCP`  | `tnnnlkbymytvtqngbbqh` | outro produto (Zapp Web V2) — **não escrever** |

Se nenhum MCP aponta para `qdlnzopxrlsoljcrcmzv`, **diga que não consegue ler o banco** e pare; não infira
estado de produção a partir de migration ou documento.

### IDs de outros projetos ainda dentro do código

| ID                     | Onde                                                                                                | O que é                                                       |
| ---------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `fqdohnmgmtaycfwsioik` | `supabase/migrations/20260721155600_*.sql:65`, `20260722112903_*.sql:132`, `20260722115149_*.sql:4` | destino errado de alertas de segurança e WhatsApp em triggers |

`tdprnylgyrogbbhgdoik` saiu do código na PR #80 (scripts, fallbacks, widget, dns-prefetch). As 3 migrations acima
são histórico: em produção nenhuma função ou cron guarda URL de outro projeto (consulta em `pg_proc`/`cron.job`,
11/11/2026); só reaparecem se forem reaplicadas do zero.

## Arquitetura de dois clients (ADR 006)

- `src/integrations/supabase/client.ts` — **só auth** (`VITE_SUPABASE_URL` + `VITE_SUPABASE_PUBLISHABLE_KEY`);
  sem as duas variáveis cai em `https://placeholder.supabase.co` e `isSupabaseConfigured` fica `false`.
- `src/integrations/supabase/externalClient.ts` — **todos os `from()` e RPC de dados**. URL/chave vêm de
  `VITE_EXTERNAL_SUPABASE_URL` / `VITE_EXTERNAL_SUPABASE_ANON_KEY`; faltando, cai no client de auth
  (`VITE_SUPABASE_*`) e só avisa em DEV (`externalClient.ts:28,30-34`). ~142 arquivos de `src/` dependem dele.
- RLS no client externo depende de `syncExternalAuth()` (sem argumento — lê a sessão internamente via
  `supabase.auth.getSession()`, `externalClient.ts:53,55`) ser chamada no `AuthContext` (`AuthContext.tsx:38,47`)
  a cada troca de sessão — mexer em auth sem isso derruba a autorização de todo o caminho de dados.
  (O ADR 006 descreve a assinatura antiga `syncExternalAuth(session.access_token)` — está desatualizado,
  não corrigido aqui por não ser arquivo deste padrão.)

Consequência prática: **o mesmo código aponta para 1 ou 2 bancos dependendo do `.env`.** Antes de testar tela,
confira as 4 variáveis; sem elas o dev server fala com o projeto que estiver em `VITE_SUPABASE_URL`.

## Regras de migration

1. Migration é arquivo em `supabase/migrations/` (415 hoje), nunca SQL colado à mão no painel.
2. **Registrada ≠ aplicada.** A auditoria mediu migrations gravadas em `supabase_migrations.schema_migrations`
   cujo SQL nunca executou (`ESTADO-ATUAL.md` §3.1-3.2). Depois de aplicar, **meça**: a tabela/policy/função
   existe? Sem `SELECT` de confirmação, não diga que aplicou.
3. O guard é `node scripts/db-drift-check.mjs` (job `DB Drift Check` no CI, obrigatório na `main`). Valida três
   invariantes: migrations repo = banco, RLS em 100% das tabelas `public`, zero grant de escrita para `anon`.
   Sem a secret `DB_MCP_URL` ele sai `0` com warning — **CI verde aqui não prova banco em dia**.
4. Nada de `GRANT ... TO anon` de escrita. O default privilege da plataforma Supabase já dá `SELECT` a `anon`
   em tabela nova criada pelo Dashboard: RLS é a única defesa nesse modelo.
5. Migration que cria trigger com `net.http_post` precisa apontar para `qdlnzopxrlsoljcrcmzv` (ver a tabela de
   IDs acima) e não embutir JWT no SQL.
6. `pg_cron`/`pg_net`: 11 jobs declarados em migrations e **26 ativos** medidos em 02/12/2026
   (`ESTADO-ATUAL.md` §4). "Existe migration" não prova job agendado — confirme o job específico no
   banco antes de dizer que funciona.
7. Migration destrutiva (`DROP`, `TRUNCATE`, `ALTER ... DROP COLUMN`), rotação de chave e mudança de grant:
   só com o dono, em PR separada, com plano de volta.

## Riscos de segurança do banco — estado medido em 2026-12-02 (`ESTADO-ATUAL.md` §4)

A lista abaixo foi escrita com medições de **2026-08-16**. Os três vermelhos foram remedidos em
02/12/2026 por consulta direta ao banco `qdlnzopxrlsoljcrcmzv` e **estão fechados** — não gaste etapa
reabrindo, e não "aproveite para corrigir" sem pedido:

- `public.exec_sql(query text)` — **FECHADO**. A função continua `SECURITY DEFINER` e **nenhuma migration
  a cria** (a única ocorrência de `exec_sql` em `supabase/migrations/` é um `REVOKE EXECUTE ... FROM anon`
  em `20260905140000_security_hotfix_validation.sql:19`) — ela veio de bootstrap externo. Mas
  `has_function_privilege('anon', ?, 'EXECUTE')` = **false**, e `authenticated` também.
- `user_roles`, `credential_vault`, `api_keys`, `roles`, `workspace_members` — **FECHADO**. **0 tabelas** do
  schema `public` com RLS desligado e **0** com `INSERT/UPDATE/DELETE/TRUNCATE` para `anon`; a escalação a
  `workspace_admin` que `useRBAC` permitia não tem mais porta de entrada.
- "176 de 215 tabelas sem RLS, legíveis por `anon`" — **FECHADO**. **267 de 267** tabelas com RLS ligado e
  **889 policies**. A ressalva de agosto ("o impacto é baixo porque estão vazias") não vale: hoje **25
  tabelas têm linhas**.
- `rag-embed-backfill` com `verify_jwt = false` usando `SERVICE_ROLE_KEY` sem checar identidade —
  **continua**, e é a exceção a auditar. O número de agosto ("outras 16 functions") não vale: hoje
  **11 das 88 edges** rodam sem `verify_jwt` (`supabase/deployment-manifest.json`: 77 `true`, 11 `false`),
  e as auditadas autenticam no handler (`bitrix24-webhook` valida HMAC; `slack-agent-notify` e
  `slack-dlq-retry` exigem secret).
- "5 tabelas com policy escrita e **RLS desligado** (policy inerte)" — **FECHADO** pelo mesmo motivo:
  se **0** tabelas estão com RLS desligado, não há policy inerte.
- "5 tabelas com policy escrita e **RLS desligado** (policy inerte)" — **FECHADO** pelo mesmo motivo:
  se **0** tabelas estão com RLS desligado, não há policy inerte.
- `workspace_secrets` — segue protegido (RLS ligado, 4 policies por dono do workspace).

O risco **aberto** que esta seção não resolve é outro: a chave de serviço exposta no histórico público
do Git (etapa 002 do `docs/qa/04-PLANO.md`, decisão do dono).

## Conexão direta ao Postgres — pooler, não `db.<ref>`

Medido em 2026-12-12. Vale para qualquer script, workflow ou agente que precise falar SQL direto.

- `db.qdlnzopxrlsoljcrcmzv.supabase.co` **não publica registro A**: a consulta DNS tipo `A` (DoH,
  `cloudflare-dns.com`) volta `Status: 0` **sem** seção `Answer` — só existe `AAAA`. A "Direct
  connection" do painel é IPv6-only e **não funciona** em runner do GitHub (IPv4) nem em WSL sem rota
  IPv6. Não gaste tempo tentando.
- Use o pooler, que tem IPv4 e hospeda o projeto:

  | | Session pooler | Transaction pooler |
  |---|---|---|
  | host | `aws-1-us-west-2.pooler.supabase.com` | idem |
  | porta | `5432` | `6543` |
  | usuário | `postgres.qdlnzopxrlsoljcrcmzv` | idem |
  | uso | migrations/DDL, sessão longa | app, queries curtas |

  O session pooler (5432) é o que serve `supabase db push`.
- Como o host foi confirmado, por dois caminhos independentes: (a) handshake do protocolo Postgres nos
  18 data centers do Supabase — só `aws-1-us-west-2` responde `SCRAM-SHA-256`, todos os outros devolvem
  `ENOTFOUND tenant/user postgres.<ref> not found`; (b) o backup
  `Fator_X_V2_funcoes_2026-12-01/config_painel/config_database_pooler.json` registra o mesmo host.
- **Entrar na `main` já aplica a migration em produção.** A integração do Supabase no GitHub (check
  `Supabase Preview` no commit da `main`) roda o que está em `supabase/migrations/`. Medido em
  27/12/2026: as 3 da #672 entraram às 16:16:36Z e o check terminou às 16:17:25Z, sem passar pelo
  `migrations-deploy.yml`. PR com migration fica em rascunho, sem entrada automática, até o dono
  liberar; ensaio, estado anterior e volta vêm antes do merge, não depois.
- `.github/workflows/migrations-deploy.yml` aplica migration com
  `supabase db push --db-url "$SUPABASE_DB_URL"`. O secret `SUPABASE_DB_URL` deve ser a URI do
  **session pooler**, nunca a conexão direta.
- A Management API (`https://api.supabase.com/v1/projects/<ref>`) responde **403** com o token `sbp_`
  que está na pasta de credenciais: não dá para descobrir configuração de banco por lá.
- **As senhas de banco em disco estão mortas** (medido em 2026-12-12): a senha da URI em
  `Fator_X_V2.txt`, a linha "Senha Postgree" do mesmo arquivo e a `connectionString` do
  `config_database_pooler.json` de 01/12 **todas** retornam `FATAL: password authentication failed`
  (testadas em `postgres` e `postgres.<ref>`, com e sem URL-decode). A senha foi rotacionada depois de
  01/12/2026. Enquanto o dono não resetar no painel e reescrever as cópias, nenhum agente consegue
  abrir conexão direta — não perca tempo testando as cópias.
