# Integrações com terceiros — referência para agentes

Ler quando mexer em Slack, Bitrix24, WhatsApp/OpenClaw, LLM gateway, HuggingFace, MCP ou A2A.
Resumo no `AGENTS.md`. Fonte medida: `docs/auditoria-estado-2026-08/09-integracoes.md` (32 integrações) —
leia-o antes de prometer qualquer uma delas.

## Regra de ouro deste arquivo

**Nenhuma integração deste repositório processou registro em produção** (tabelas vazias, zero cron ativo).
Classificação medida: 3 TOTAL (HuggingFace, Lovable AI Gateway, Sentry — e "total" só por construção de
código), 17 PARCIAL, 6 SUGERIDO, 6 MORTO. Antes de dizer "integrado", siga o fio até um request real.

## Segredo de workspace (`workspace_secrets`): como ler e gravar

Medido em produção em 27/12/2026: a tabela tem `encrypted_value bytea` (nulo permitido) e `key_value text NOT NULL`.
A `20260405225419_*.sql` removia `key_value`; uma migration posterior a trouxe de volta, e hoje ela só existe para
satisfazer o `NOT NULL`: o valor mora em `encrypted_value` e `key_value` é gravado vazio (`src/services/settingsService.ts`).

- **Ler o valor**: só no servidor, por `_shared/workspaceSecrets.ts`. Tela e service listam nomes, nunca valores.
- **Gravar**: `src/services/settingsService.ts` ou `llmGatewayService.ts`. Não escreva segredo em `key_value`.
- As edges `bitrix24-oauth`, `bitrix24-api` e `bitrix24-webhook`, que liam a coluna antiga, foram removidas.

**`llm-gateway`:** a chave própria do workspace é lida por `_shared/workspaceSecrets.ts` (service_role, depois
de conferir o workspace) e entra primeiro na cadeia. Sem ela, a cadeia tem as duas chaves de env (`HF_API_TOKEN`,
`DEEPSEEK_API_KEY`) → **DeepSeek é o provedor LLM das edges** (`_shared/ai-provider.ts`; trocou o Lovable AI Gateway,
cuja `LOVABLE_API_KEY` nunca existiu no projeto `qdlnzopxrlsoljcrcmzv`). Outra edge que precise chamar o gateway
sem usuário logado usa `_shared/gatewayServico.ts`: `service_role` + `workspace_id` explícito.

## Por integração — o que checar antes de tocar

- **Slack** (7 edges, HMAC v0 real, dedupe, DLQ, circuit breaker, 7 componentes de UI): o fio mais completo.
  Quebra em (a) trigger de `security_alerts` apostando no projeto Supabase errado
  (`supabase/migrations/20260722112903_*.sql:132`), (b) **zero cron agendado** (DLQ/cleanup/RAG sync existem só
  no doc), (c) cron de DLQ lê `current_setting('app.settings.service_role_key')` — GUC provavelmente não setada,
  (d) `slack-agent-notify` sem nenhum chamador. Secrets: `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET`, sem fallback.
- **Bitrix24**: aposentado (`docs/SUBSTITUICAO-BITRIX24.md`). Sobrou o importador pontual `crm-bitrix-sync`; não religue nada.
- **WhatsApp**: 3 caminhos. `whatsapp-router` (via OpenClaw) é o único com `verify_jwt=false` correto, mas o
  trigger de autoreply posta no projeto errado (`20260721155600_*.sql:65`) e engole o erro com
  `EXCEPTION WHEN OTHERS THEN RETURN NEW` — nada aparece em log. Envio direto do navegador com credencial de
  provedor está classificado como MORTO: não reanime sem decisão do dono.
- **HuggingFace / DeepSeek / Sentry**: os três ligados por env. Mudança aqui afeta custo → avise. Chat (texto e
  imagem) vai ao DeepSeek com `DEEPSEEK_API_KEY`, só no `deepseek-flash` e com o raciocínio desligado: use
  `AI_CHAT_DEFAULTS` de `_shared/ai-provider.ts`; Pro/reasoner é proibido pelo dono. Ficam na OpenRouter
  (`OPENROUTER_API_KEY`), por falta no DeepSeek: `voice-transcribe` (áudio), a voz de `notebook-podcast-generate`
  (TTS) e `rag-embed-v2` (embeddings).
- **MCP**: `datahub-mcp-server` é servidor próprio (edge). O `agent.json` da raiz aponta 3 MCPs em
  `*.workers.dev` (Bitrix24, n8n, chrome) que são SUGERIDO — não trate como infraestrutura do produto.
  `MCPServerManager` (registro de servidores externos) está MORTO.
- **A2A** (`supabase/functions/a2a-server`), **browser-agent-run**, **voz (TTS/STT)**, **OCR**: PARCIAIS.
- **OpenClaw** (gateway self-hosted, pasta `openclaw/`): precisa de instância no ar (`OPENCLAW_URL`,
  `OPENCLAW_API_TOKEN`); `scripts/openclaw-remediation.sh` e `openclaw/docs/` têm o plano de instalação.
- **E-mail e Pagamentos**: SUGERIDO. `sendEmail()` retorna sucesso sem entregar — não use como prova de nada.
- **Guardrails** (`supabase/functions/guardrails-engine`): 4 camadas (`input → dialog → output → runtime`) com
  4 rails (prompt injection, PII, toxicidade, vazamento de segredo). Falham **em aberto e em silêncio** —
  não conte com eles como controle de segurança.

## Segredos das integrações

- Edge: `npx supabase secrets set` (ou painel). Nunca em migration, nunca em `src/`, nunca no chat.
- O repo já teve JWT anônimo de terceiro projeto hardcoded em migration (`09-integracoes.md` §4) — se você
  encontrar chave em SQL, reporte ao dono em vez de "só corrigir".
- `supabase/config.toml` tem **12** entradas de `verify_jwt` para **88** edges: as demais rodam com o
  default da plataforma. O retrato completo está em `supabase/deployment-manifest.json` (**77 `true`, 11
  `false`**) e `scripts/deploy-edge-functions.sh` derruba o deploy se uma edge não tiver entrada lá.
  Trocar esse flag é mudança de segurança — PR aberta + dono.
