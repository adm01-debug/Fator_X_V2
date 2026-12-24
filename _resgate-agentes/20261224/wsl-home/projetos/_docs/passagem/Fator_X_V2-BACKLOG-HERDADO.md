# Backlog herdado dos chats do Copilot — Fator_X_V2 (02/12/2026)

Tarefas que ficaram abertas (`session.db` → todos) nos chats arquivados. NÃO VERIFICADAS: confira no código antes de executar;
marque cada uma como feita / pendente / obsoleta com evidência. "Passos de processo" e itens já resolvidos pelo PR citado foram omitidos.

## Segurança (7)

- [pending] **Tornar edge contract test resiliente a secrets ausentes** — quick-agent-test valida env após Zod; contrato pula com warning quando edge retorna [ENV-MISSING]; espelhar padrão VITE_SUPABASE_URL do ci.yml _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Tornar edge-contract_test resiliente a env ausente** — Skip+warn quando edge responde 5xx por [ENV-MISSING]/secret_not_configured, espelhando padrão VITE_SUPABASE_URL do ci.yml; manter estrito quando env configurada _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Documentar intenção RLS das 18 tabelas sem policy** — service_role-only vs client-exposed _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [blocked] **Configurar secrets de edge** — DEEPSEEK_API_KEY/OPENROUTER_API_KEY/OPENCLAW_WEBHOOK_SECRET - valores reais nunca fornecidos; bloqueado ate usuario enviar _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Atualizar edge-deploy secrets** — apply OPENROUTER_API_KEY, HERMES_API_KEY, HERMES_BASE_URL, OPENCLAW_WEBHOOK_SECRET; remover DEEPSEEK/LOVABLE _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Criar branch, commit e PR** — claude/chore-llm-openrouter-hermes-261121-HHMM; regra 8 (secrets/workflow) = PR aberta aguardando dono _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Removendo edges mortas apply-fixes e seed-fix-rls** — Ambas chamam rpc exec que nao existe no banco; script legado com CREATE POLICY USING(true) para authenticated = alavanca de bypass de RLS _(chat: FATOR X V2 | BRANCHS ABERTAS)_

## Demais (24)

- [in_progress] **Avaliar estado de todas as PRs abertas** — Listar PRs, verificar checks, identificar blockers _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Workflows de main 100% verdes** — Confirmar runs de main _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Verificar deploys de cada merge** — Confirmar Vercel production _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Mover requireEnv para após Zod no quick-agent-test** — Payload inválido deve retornar 4xx contrato independente de env; requer env só no fluxo válido _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Montar worktrees para work** — Usar worktrees git em files/fatorx para main, pr72, pr63, pr65 _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [in_progress] **Adicionar zod às rotas de entrada** — authSchemas.ts criado; AuthPage/ResetPassword/Service integrados; typecheck rodando _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Trigger de auditoria p/ audit_events/audit_log** — 0 triggers %audit%; documentar mecanismo real ou criar _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Corrigir dívida otel-edge.ts:237** — deno check limpo sem --no-check _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Habilitar noUncheckedIndexedAccess** — novo tsconfig + limpar erros incrementais _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Mapear FKs/constraints + sequences vs max(id)** — auditoria de banco _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Checklist de dependências circulares** — script de CI ou eslint-plugin-import _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Item 5: trigger de auditoria audit_events/audit_log** — Investigar mecanismo real de escrita de audit (audit_log via supabaseExternal, audit_events insert direto). Trigger ou documentar. _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Item 9: mapear FKs/constraints + sequences vs max(id)** — Queries no banco real via Management API. _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Item 10: checklist de dependências circulares** — Medir com madge/npx sem dependência nova se possível. _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Adicionar checkRateLimit no cost-calculator** — Aplicar commit 846ef56a (chore/10-10-roadmap): rate limit RATE_LIMITS.heavy após OPTIONS no cost-calculator/index.ts _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Adicionar checkRateLimit no product-mockup** — Aplicar commit 846ef56a corrigido: rate limit sem os imports quebrados (_checkRateLimit com underscore) do commit original _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Adicionar MAX_BODY_SIZE no webhook-receiver** — Aplicar do pr6: limite de 10MB com 413 antes do parse, faltante na main _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Migrar ai-provider para OpenRouter** — Trocar AI_API_KEY_ENV para OPENROUTER_API_KEY, URL para openrouter.ai, modelos default deepseek/deepseek-chat e deepseek/deepseek-reasoner com override OPENROUTER_MODEL(_PRO) _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Adicionar provider Hermes no llm-gateway** — Chain com HERMES_API_KEY + HERMES_BASE_URL (priority após OpenRouter env), dispatch callOpenAICompatible com case hermes, streaming branch _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Documentar novas envs no .env.example** — OPENROUTER_API_KEY/MODEL(_PRO), HERMES_API_KEY/BASE_URL _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Regenerar manifest e matriz de edges** — node scripts/edge-deploy/generate-manifest.mjs + scripts/ci/gerar-matriz-edge-tabela.mjs _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [in_progress] **Corrigindo migration-evidence.json do Lalamove** — Declarar as 6 migrations comment-only (ledger-only/comment-only) com file_sha256, ledger_name e ledger_statements_sha256 para o check-migration-drift sair do vermelho na main _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Ligando os guardas de banco no CI** — Nenhum guarda do scripts/db-audit roda em CI hoje; sem isso nenhuma verificacao de banco e obrigatoria (regra 8) _(chat: FATOR X V2 | BRANCHS ABERTAS)_
- [pending] **Verificando resultado no banco vivo e no repo** — Rodar check-migration-drift e supabase-usage-guard novamente e comprovar exit 0 _(chat: FATOR X V2 | BRANCHS ABERTAS)_

Omitidos: resolvido-pelo-PR=13, passo-de-processo=4
