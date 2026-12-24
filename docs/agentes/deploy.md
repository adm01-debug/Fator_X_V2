# Deploy (Vercel, Lovable e edge functions) — referência para agentes

Ler quando for confirmar um deploy, mexer em env var do front, domínio ou subir edge function.
Resumo no `AGENTS.md`. Tudo abaixo foi medido em 2026-11-08 pelos MCPs de Vercel e GitHub.

**Decisão do dono (2026-11-08): a Vercel é o caminho oficial de deploy do front.** O Lovable continua
documentado no RUNBOOK como alternativa histórica, mas não é para onde este arquivo aponta o agente por
padrão — reative a Vercel antes de considerar o Lovable.

`index.html` declara o canônico, `og:url`, `twitter:url` e o `url` do JSON-LD como
`https://fator-x-v2.vercel.app` (corrigido em 11/12/2026; antes apontavam para `superagent-lab.lovable.app`,
que é cópia atrasada).

## Dois caminhos de publicação

| Caminho                                                      | Como                                                                           | Estado medido                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Vercel** — projeto `fator-x-v2`, time `promo-brindes-2027` | Git integration no repo; framework `vite`, Node **24.x**                       | Vercel publica produção a cada merge em `main` — último medido **10/12/2026** (`081061b5b`, deploy `Production` 15:28 UTC, `state: success`); o host `https://fator-x-v2.vercel.app/` respondeu **HTTP 200** com o HTML do app a uma requisição anônima no mesmo dia; ver a nota de 02/12/2026 abaixo |
| **Lovable** — `docs/RUNBOOK.md`                              | edição no Lovable Chat → preview → botão **Publish**; rollback por **History** | Caminho documentado como oficial no RUNBOOK; `lovable-tagger` e `@lovable.dev/cloud-auth-js` estão no `package.json`                                                                                                                                                                                  |

> ## ⚠️ Atualização medida em 02/12/2026 — a Vercel voltou a publicar produção
>
> Tudo o que está abaixo desta nota descreve o estado de **2026-11-08** e **não vale mais** para a
> primeira pergunta ("merge em `main` publica?"). Medido hoje por `list_deployments` (MCP Vercel,
> `app=fator-x-v2`, `target=production`): **6 deploys de produção `READY` em sequência**, um para cada
> merge em `main` desta sessão — commits `200caea2`, `05ac47e7`, `f031c32e`, `d4138426`, `9307085c`,
> `58d11477`. Nenhum `BLOCKED`.
>
> Também medido hoje: os cabeçalhos de segurança do `vercel.json` chegam na resposta de produção
> (`x-frame-options: DENY`, CSP com `frame-ancestors 'none'`), o que só é possível se o build novo
> estiver no ar.
>
> **Portanto: merge em `main` = produção publicada na Vercel.** O que continua valendo do texto antigo é
> o aviso de instabilidade do check `Vercel` em PR e a nota sobre o `Vercel Agent Review`. Confirme sempre
> pelo `state` do deploy, nunca pela PR anterior ter passado.
>
> Edge functions: medido no run `46870723669` que o merge publica as **88** pelo
> `.github/workflows/edge-deploy.yml`, e que o `scripts/deploy-edge-functions.sh` lê o `verify_jwt` de cada
> uma do manifesto (não passa mais `--no-verify-jwt` para todas).

**Consequência prática:** os merges na `main` posteriores a 2026-09-05 **não têm deploy de produção
correspondente** na Vercel, e o projeto está com `live: false`. Ou seja: **merge em `main` não está, hoje,
publicando produção pela Vercel.** Por que parou é **NÃO VERIFICADO** (não abri a configuração de Git do
projeto no painel).

**O que está medido é o bloqueio do preview de PR:** os deploys dos commits `47dee06`, `cac651b` e `297d4fc`
(PR #69) voltaram com `state: BLOCKED` — a Vercel não buildou — e o `vercel[bot]` explicou por quê:
_"GitHub couldn't verify an account for commit ... Vercel blocks this deployment before it can verify the
account's access to the team"_ (marcador `vercel-commit-author-required`).

**Causa isolada (medida via MCP Vercel):** o time `promo-brindes-2027` **já tem** a conta GitHub `adm01-debug` como
membro (`list_team_members` → `adm01-5665`, role `OWNER`, `github.login: "adm01-debug"`). O time está
corretamente ligado — não é isso que falta. O que falta é mais específico: os commits bloqueados têm autor
`adm01-debug <comercial@aquarellaprint.com.br>`, e o GitHub não consegue confirmar esse **e-mail** como
verificado na conta `adm01-debug` (distinto do e-mail `adm01@promobrindes.com.br` que a Vercel reconhece).
Sem essa verificação, o vínculo commit → conta GitHub → acesso ao time falha, mesmo com o time certo.

**Correção (22:39 UTC): não está resolvido, é intermitente.** O commit `e2c8afa`
(PR #69) gerou preview `READY` (`dpl_4MSZWArGX12g58AZ9G7HzWNVkq5y`), mas o commit seguinte `33bd6e9` — mesmo
e-mail de autor `comercial@aquarellaprint.com.br`, mesma branch — voltou a vir `BLOCKED` com o mesmo
`vercel-commit-author-required`. Os dois commits usam o mesmo e-mail; a causa não é (só) o e-mail não
verificado — é algo intermitente do lado da Vercel (cache da verificação de conta? checagem por commit, não
por branch?). **NÃO VERIFICADO** o que diferencia os dois casos. Trate o check `Vercel` como instável até
novo padrão aparecer: confirme sempre pelo `state` do deploy (`list_deployments`), nunca pela PR anterior
ter passado.

Fato separado, não confundir com o acima: o check `Vercel Agent Review` (review por IA, não deploy) sai
`NEUTRAL` com _"Review skipped because usage billing is not enabled for this team"_ — isso é sobre o review
por IA da Vercel, não sobre o deploy em si.

Antes de dizer "está no ar", confirme o deploy — `list_deployments` com `target=production` e `state=READY`,
conferindo o `githubCommitSha` — e, se não houver, diga que o merge ficou sem deploy.

Domínios da Vercel: `fator-x-v2.vercel.app`, `fator-x-v2-juca1.vercel.app`,
`fator-x-v2-git-main-juca1.vercel.app`. **SSO protection ligado** (`all_except_custom_domains`): abrir essas
URLs sem sessão Vercel dá tela de login — não confunda isso com app quebrado.

## Edge functions

- **Sobem no merge** pelo workflow `.github/workflows/edge-deploy.yml`, que dispara em push na `main` tocando
  `supabase/functions/**`, `supabase/config.toml` ou `scripts/deploy-edge-functions.sh` (também
  `workflow_dispatch`). O `verify_jwt` por função vem de `supabase/deployment-manifest.json`.
- Caminho manual: `bash scripts/deploy-edge-functions.sh` (precisa de `SUPABASE_ACCESS_TOKEN`) ou o painel
  Supabase.
- `scripts/deploy-edge-functions.sh:8`, `scripts/set-secrets.sh:8` e `scripts/generate-types.sh:8` fazem
  `supabase link` no projeto oficial `qdlnzopxrlsoljcrcmzv` (corrigido na PR #80).
- `verify_jwt = false` por função fica em `supabase/config.toml`. Mexer nisso é mudança de segurança: PR
  aberta e chamar o dono.
- Logs: Lovable Cloud → Edge Function Logs, ou painel Supabase do projeto oficial.

## Env vars do front

- `VITE_*` é **público**: entra no bundle em build. Nunca ponha segredo de servidor com prefixo `VITE_`.
- O projeto da Vercel tem **36 entradas** de env (production + preview). Entre elas, duas categorias que
  precisam de decisão do dono (não li nenhum valor, e não se deve ler):
  1. **Segredo de servidor com prefixo `VITE_`** — `VITE_RESEND_API_KEY`, `VITE_TWILIO_AUTH_TOKEN`,
     `VITE_LANGFUSE_SECRET_KEY`, `VITE_GOOGLE_MAPS_API_KEY`: se tiverem valor real, estão **no bundle**, logo
     públicos → rotacionar e mover para edge function/secret.
  2. **Segredo de servidor sem prefixo** — `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `HUGGINGFACE_API_KEY`,
     `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`, `BITRIX24_WEBHOOK_TOKEN`, `TWILIO_AUTH_TOKEN`,
     `WHATSAPP_ZAPI_TOKEN`, `WHATSAPP_EVOLUTION_TOKEN`: num SPA estático **não são usados em runtime** (só
     existiriam no build), então estão guardados no lugar errado. O lugar deles é `supabase secrets set`.
- As variáveis que o app realmente lê estão em `.env.example` (4 de Supabase + Sentry/Langfuse/OTel/app).
  Sem `VITE_SUPABASE_URL`/`VITE_SUPABASE_PUBLISHABLE_KEY` o client cai em placeholder e
  `isSupabaseConfigured` fica `false` (`src/integrations/supabase/client.ts:5-10`).

## Checklist ao reportar deploy

1. PR mergeada (squash) e branch apagada.
2. `Build` verde no CI **não é deploy** — é só build de validação.
3. Deploy de produção: `list_deployments` (`target=production`, `state=READY`) com `githubCommitSha` igual ao
   commit do merge. Sem isso → "mergeado, sem deploy confirmado".
4. Comportamento verificado (request, log ou query real), não "deveria funcionar".
