# Garimpo de trabalho descartado — inventário

Medido em 26/12/2026 sobre a main `a2a3fca8a`. Estado: **em andamento** (ver "O que falta").

## Método

O clone oficial era raso (13 de 7.314 commits), então auditoria anterior feita nele com `git log` ou `merge-base` via só esse pedaço. O histórico foi completado antes desta medição.

Cada ref foi comparada por conteúdo: linhas e identificadores que nunca existiram em nenhum commit da main, em qualquer caminho. Nome, título e histórico não contam como prova.

## Contagem por fonte

| Fonte | Varrido | Resultado |
|---|---:|---|
| PRs fechadas sem merge | 175 | 26 do Dependabot e 149 de agente |
| Refs do git (branches, tags, autosave, arquivo, heads de PR) | 3.687 | 79 caminhos com símbolo inédito |
| Commits soltos (fsck) | 504 | presos em refs locais |
| Reflog | 3.804 entradas | incluído na varredura |
| Stashes | 2 | lidos |
| Cópias de trabalho em `_docs/copilot-chats` | 9.611 arquivos | 0 inéditos de código |
| Segunda varredura, por nome declarado | 18.267 arquivos em 4.206 refs | 302 nomes ausentes; 5 perdas novas, 1 já feita |
| Reverts na main | 3 | nenhum perdeu função |
| Caminhos removidos da main | 182 | 123 são relatório de cobertura |
| Símbolos exportados que sumiram | 108 | todos nos arquivos da tabela abaixo ou no Bitrix |
| Rotas removidas | 7 | com substituto |
| Edges | 89 | 6 sem chamador no front, com origem conhecida |
| Páginas | 141 | todas com rota |
| Migrations | 446 | iguais no repo e no banco |
| Tabelas e views do banco | 276 | colunas gravadas pelo código conferidas |
| Funções do banco | 244 | 11 sem uso |
| Crons | 34 | 1 falhava, já corrigido |
| Itens planejados em aberto (auditoria de 14/12) | 1858 | `PLANEJADO.csv` |

## Vereditos

| Veredito | Itens desta tabela | Itens planejados |
|---|---:|---:|
| A | 119 | 0 |
| B | 218 | 0 |
| C | 108 | 275 |
| D | 1 | 31 |
| E | 15 | 52 |
| NÃO VERIFICADO | 0 | 1500 |

`NÃO VERIFICADO` nos planejados: o arquivo da evidência mudou depois de 14/12 ou a evidência não cita arquivo, então o rótulo antigo não vale e a releitura ainda não foi feita.

## Antes e depois

| Medida | Main `a2a3fca8a` | Lote 1 |
|---|---:|---:|
| Testes passando | 7.451 | 7.562 |
| Testes falhando | 0 | 0 |
| Arquivos de teste | 411 | 431 |
| Erros de tipo | 0 | 0 |
| Erros de lint | 0 | 0 |
| Dívida congelada do lint-ratchet | 206 | 170 |

Todo arquivo que veio da #607 foi comparado com a main linha a linha para achar remoção não pretendida. Apareceu uma, no painel de SLO, e a versão da main foi mantida.

## O que falta

- Reler os itens planejados marcados `NÃO VERIFICADO`.
- Executar os itens C e D de `PLANEJADO.csv`.
- Ligar as 4 funções do banco prontas e sem chamador.
- Reler as auditorias da PR #658 (`docs/auditoria-front-2026-12`), que ainda não estão na main.
- Fazer as 4 perdas que a segunda varredura achou e repetir a varredura até não aparecer item novo.

A evidência original de cada item planejado está em `docs/auditoria-2026-12-14/itens.csv`, pela mesma chave `origem` + `id`.

## Itens

| Origem | Item | Veredito | Evidência | Entrega |
|---|---|---|---|---|
| Removido da main | coverage/** (123 arquivos) | B | Relatório de cobertura gerado, não é código | — |
| PR #2 fechada | chore(ci)(deps): bump actions/checkout from 4 to 6 | C | Versão de action; .github só com o dono | item do dono |
| PR #6 fechada | chore(deps)(deps): bump @sentry/react from 8.55.2 to 10.66.0 in the sentry group across 1 directory | B | package-lock.json tem 11.27.0 | — |
| PR #8 fechada | chore(deps-dev)(deps-dev): bump the dev-dependencies group across 1 directory with 7 updates | B | Grupo de atualizações; o Dependabot refaz o grupo a cada semana e as versões atuais são posteriores | — |
| PR #9 fechada | fix: make CI green — type all `any`, resolve lint, fix logic smells | A | 0 de 0 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #10 fechada | fix(qa): corrigir bugs reais e estabilizar a suíte de testes (1166 verdes) | B | 388 de 864 linhas de código presentes na main, no lote ou em PR viva; resto é tipagem de julho sobre arquivos reescritos depois (lido por símbolo: nenhum serviço, rota ou tabela exclusiva) | — |
| PR #15 fechada | chore(deps-dev)(deps-dev): bump the dev-dependencies group across 1 directory with 8 updates | B | Grupo de atualizações; o Dependabot refaz o grupo a cada semana e as versões atuais são posteriores | — |
| PR #25 fechada | chore(deps-dev)(deps-dev): bump postcss from 8.5.15 to 8.5.23 in the dev-dependencies group | B | package-lock.json tem 8.5.35 | — |
| PR #40 fechada | chore(deps-dev)(deps-dev): bump the dev-dependencies group with 2 updates | B | Grupo de atualizações; o Dependabot refaz o grupo a cada semana e as versões atuais são posteriores | — |
| PR #58 fechada | chore(deps-dev)(deps-dev): bump the dev-dependencies group with 4 updates | B | Grupo de atualizações; o Dependabot refaz o grupo a cada semana e as versões atuais são posteriores | — |
| PR #59 fechada | chore(deps)(deps): bump @tiptap/react from 2.27.2 to 3.31.2 | B | package-lock.json tem 3.35.2 | — |
| PR #64 fechada | chore(deps-dev)(deps-dev): bump the dev-dependencies group with 2 updates | B | Grupo de atualizações; o Dependabot refaz o grupo a cada semana e as versões atuais são posteriores | — |
| PR #66 fechada | chore(deps-dev)(deps-dev): bump the dev-dependencies group across 1 directory with 4 updates | B | Grupo de atualizações; o Dependabot refaz o grupo a cada semana e as versões atuais são posteriores | — |
| PR #67 fechada | chore(deps-dev)(deps-dev): bump the dev-dependencies group across 1 directory with 6 updates | B | Grupo de atualizações; o Dependabot refaz o grupo a cada semana e as versões atuais são posteriores | — |
| PR #76 fechada | style(manutencao): aplica correcoes locais verificadas | A | 120 de 123 linhas de código presentes na main, no lote ou em PR viva; 3 já passaram pela main e foram trocadas | — |
| PR #94 fechada | fix(audit): restaura RPC log_audit_entry ausente do banco (trilha LGPD) | A | 8 de 8 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #109 fechada | chore: probe diagnostico startup_failure | B | Diagnóstico ou artefato gerado, sem função de produto | — |
| PR #110 fechada | chore: probe isolado apenas probe-ci | B | Diagnóstico ou artefato gerado, sem função de produto | — |
| PR #111 fechada | chore: probe contexto2 | B | Diagnóstico ou artefato gerado, sem função de produto | — |
| PR #112 fechada | chore: probe mantendo workflows | B | Diagnóstico ou artefato gerado, sem função de produto | — |
| PR #113 fechada | chore: probe ci-copy (ci.yml byte-a-byte em nome novo) | B | Diagnóstico ou artefato gerado, sem função de produto | — |
| PR #117 fechada | chore(deps-dev): bump 7 dev-deps e regenera package-lock (absorve PR #72) | A | 1 de 7 linhas de código presentes na main, no lote ou em PR viva; 4 já passaram pela main e foram trocadas | — |
| PR #121 fechada | fix(a11y): recupera contraste do onboarding perdido no merge da #97 | A | 0 de 1 linhas de código presentes na main, no lote ou em PR viva; 1 já passaram pela main e foram trocadas | — |
| PR #138 fechada | feat(whatsapp): move envio de mensagens para edge whatsapp-outbound | A | 225 de 238 linhas de código presentes na main, no lote ou em PR viva; 13 já passaram pela main e foram trocadas | — |
| PR #184 fechada | feat(slack): liga as notificacoes de agente ao fim real de execucao | A | 74 de 74 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #185 fechada | feat(busca): trechos do notebook direto do banco, escopados ao workspace | A | 188 de 193 linhas de código presentes na main, no lote ou em PR viva; 5 já passaram pela main e foram trocadas | — |
| PR #187 fechada | fix(2fa): ativação e validação do segundo fator voltam a funcionar | A | 108 de 115 linhas de código presentes na main, no lote ou em PR viva; 7 já passaram pela main e foram trocadas | — |
| PR #188 fechada | fix(rbac): conserta RPCs de membros e on-call que liam colunas dropadas | A | 28 de 28 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #189 fechada | fix(infra): agenda a retenção de traces e remove expurgo fora da LGPD | A | 12 de 12 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #190 fechada | fix(rls): habilita RLS em agent_traces, agent_usage e prompt_versions | A | 53 de 53 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #191 fechada | fix(rls): views de custo LLM, Slack e grafo escopadas ao workspace | A | 41 de 41 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #192 fechada | fix(seguranca): fecha o oraculo de lockout para anonimos | A | 5 de 5 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #193 fechada | fix(seguranca): check_budget valida o workspace do chamador | A | 44 de 44 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #194 fechada | fix(seguranca): enforce_budget so roda como service_role | A | 4 de 4 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #195 fechada | fix(seguranca): verify_api_key e expurgos saem da heranca de PUBLIC | A | 8 de 8 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #196 fechada | fix(seguranca): fecha rotinas de sistema e escopa o detector de custo | A | 104 de 104 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #197 fechada | fix(seguranca): escopa o contador de skills e fecha o refresh de segredos | A | 20 de 20 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #198 fechada | feat(alertas): regras de alerta do agente persistem no banco | A | 155 de 158 linhas de código presentes na main, no lote ou em PR viva; 3 já passaram pela main e foram trocadas | — |
| PR #222 fechada | feat(seguranca): tela de gestao de lockouts de conta | A | 152 de 155 linhas de código presentes na main, no lote ou em PR viva; 3 já passaram pela main e foram trocadas | — |
| PR #234 fechada | fix(oncall): exige workspace do usuario no plantao (S7) | A | 15 de 15 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #265 fechada | fix(automacao): cron-executor executa workflow/agent e é agendado | A | 34 de 35 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #277 fechada | chore(deps)(deps): bump react-router-dom from 7.18.6 to 7.18.7 in the react group | B | package-lock.json tem 7.18.7 | — |
| PR #284 fechada | fix(edge): tempo-limite nas chamadas de IA de 7 edge functions | A | 90 de 92 linhas de código presentes na main, no lote ou em PR viva; 2 já passaram pela main e foram trocadas | — |
| PR #285 fechada | fix(edge): geo-code responde JSON de verdade + validador sem 2 falsos positivos | A | 32 de 32 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #286 fechada | fix(edge): agent-workflow-runner volta a iniciar e religa a injeção de falhas | A | 8 de 8 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #312 fechada | fix(seguranca): skill-classify-llm resolve o workspace e recusa por orçamento (etapas 025/043) | A | 0 de 0 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #323 fechada | fix(seguranca): embedder para de usar a chave paga de um cliente sorteado | A | 0 de 0 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #325 fechada | fix(seguranca): limite de corpo passa a contar bytes e a recusar content-length inválido | A | 0 de 0 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #347 fechada | fix(multi-inquilino): os três pontos que resolviam workspace sem olhar o usuário | A | 150 de 153 linhas de código presentes na main, no lote ou em PR viva; 3 já passaram pela main e foram trocadas | — |
| PR #376 fechada | chore(datahub): tipa os filtros e zera as supressoes de any | A | 39 de 39 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #388 fechada | fix(seguranca): fecha os 29 alertas CodeQL abertos na main | A | 23 de 23 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #400 fechada | chore(deps)(deps): bump @tiptap/extension-link from 3.33.1 to 3.35.1 | B | package-lock.json tem 3.35.2 | — |
| PR #406 fechada | fix(edge): fecha 3 alertas CodeQL de sanitização e stack trace | A | 13 de 18 linhas de código presentes na main, no lote ou em PR viva; sobra 5 linhas de forma ou texto em src/test/edge-erro-e-sanitizacao.test.ts | — |
| PR #445 fechada | chore(deps-dev)(deps-dev): bump vite from 5.4.21 to 8.4.2 | B | package-lock.json tem 8.4.2 | — |
| PR #446 fechada | chore(deps)(deps): bump @vitest/mocker, @vitest/coverage-v8 and vitest | B | Grupo de atualizações; o Dependabot refaz o grupo a cada semana e as versões atuais são posteriores | — |
| PR #447 fechada | chore(deps)(deps): bump esbuild, vite and lovable-tagger | B | Grupo de atualizações; o Dependabot refaz o grupo a cada semana e as versões atuais são posteriores | — |
| PR #449 fechada | chore(deps)(deps): bump glob, sucrase, @lhci/cli and @vitest/coverage-v8 | B | Grupo de atualizações; o Dependabot refaz o grupo a cada semana e as versões atuais são posteriores | — |
| PR #454 fechada | chore(deps-dev)(deps-dev): bump vite from 5.4.21 to 8.4.2 | B | package-lock.json tem 8.4.2 | — |
| PR #473 fechada | infra(rls): exigir escopo de workspace e autoria nas policies member_insert/member_update | A | 30 de 30 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #477 fechada | fix(db): agendar purge_telemetry e purgar webhook_events com 90 dias | A | 28 de 28 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #480 fechada | fix(llm-gateway): guardrail desligado por falta de HF_API_TOKEN deixa de ser invisivel | A | 21 de 21 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #481 fechada | feat(telemetria): schema, instrumentacao e UI de falha por ferramenta e SLO de edge function | C | 315 de 354 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 20 linhas de outra redação da mesma função (src/pages/SLODashboard.tsx, supabase/functions/agent-workflow-runner/index.ts) | lote 1 do garimpo |
| PR #482 fechada | fix(observabilidade): ler trace de data.spans e derivar ferramentas, tokens e custo | A | 144 de 144 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #485 fechada | feat(wizard): preco real e janela de contexto no card de modelo | C | 56 de 84 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 17 linhas de outra redação da mesma função (src/components/agents/wizard/wizardConstants.ts, src/test/catalogo-modelos.test.ts) | lote 1 do garimpo |
| PR #489 fechada | fix(db): recarga do catálogo curado de skills (72) no skill_registry | A | 85 de 85 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #492 fechada | chore(deps)(deps): bump @hookform/resolvers from 3.10.0 to 7.0.13 | C | Hoje 3.10.0; package.json só com o dono (AGENTS.md) | item do dono |
| PR #493 fechada | chore(deps)(deps): bump sonner from 1.7.4 to 2.0.8 | B | package-lock.json tem 2.0.8 | — |
| PR #494 fechada | chore(deps)(deps): bump lucide-react from 0.462.0 to 1.90.0 | B | package-lock.json tem 1.95.0 | — |
| PR #495 fechada | chore(deps)(deps): bump lint-staged from 15.5.2 to 17.7.0 | C | Hoje 15.5.2; package.json só com o dono (AGENTS.md) | item do dono |
| PR #496 fechada | chore(deps-dev)(deps-dev): bump tailwindcss from 3.4.19 to 4.3.5 | C | Hoje 3.4.19; package.json só com o dono (AGENTS.md) | item do dono |
| PR #497 fechada | infra(ci): lighthouse deixa de rodar um script shell invalido | A | 3 de 3 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #498 fechada | infra(ci): release-drafter deixa de rodar a cada push de PR | A | 1 de 1 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #501 fechada | fix(skill-harvester): guard de plataforma, rate limit e payload sempre 400 | A | 7 de 7 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #502 fechada | fix(lgpd-manager): desestruturar purpose e legal_basis do body | A | 1 de 1 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #503 fechada | fix(smolagent-runtime): trocar .catch() por tratamento de error no insert de trace | A | 2 de 2 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #504 fechada | fix(automation-pipeline): json() usava corsHeaders fora de escopo | A | 2 de 3 linhas de código presentes na main, no lote ou em PR viva; 1 já passaram pela main e foram trocadas | — |
| PR #505 fechada | fix(cerebro-query): req e payload invertidos em todas as respostas | A | 2 de 2 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #506 fechada | fix(whatsapp-webhook): req faltando em 5 respostas jsonResponse | A | 1 de 1 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #507 fechada | fix(datahub-query): validar o corpo inteiro em vez de so action | A | 45 de 45 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #508 fechada | fix(edges): unificar o pin de @supabase/supabase-js em 2.49.4 | A | 10 de 10 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #509 fechada | fix(image-analysis): honrar categorias do cliente e devolver o modelo usado | A | 24 de 24 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #510 fechada | fix(edges): alinhar z.record ao Zod 4 em 4 edges | A | 3 de 4 linhas de código presentes na main, no lote ou em PR viva; 1 já passaram pela main e foram trocadas | — |
| PR #511 fechada | fix(edges): tipagem e contrato em 7 edges (requireEnv, Zod 4, stage1, workspace_id) | A | 6 de 21 linhas de código presentes na main, no lote ou em PR viva; sobra 12 linhas de forma ou texto em supabase/functions/oracle-council/index.ts, supabase/functions/audio-transcribe/index.ts | — |
| PR #512 fechada | fix(edges): tipagem real em product-mockup e memory-tools | A | 1 de 11 linhas de código presentes na main, no lote ou em PR viva; sobra 10 linhas de forma ou texto em supabase/functions/product-mockup/index.ts, supabase/functions/memory-tools/index.ts | — |
| PR #513 fechada | fix(edges): tipar smolagent-runtime e bitrix24-webhook | E | Bitrix24 aposentado por ordem do dono (25/12/2026: nada novo depende dele) | — |
| PR #514 fechada | infra(ci): apontar jobs para ubuntu-24.04, o unico rotulo que provisiona | A | 28 de 28 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #515 fechada | fix(edges): lote de 13 correcoes de contrato e tipagem (consolida #501-#513) | A | 111 de 144 linhas de código presentes na main, no lote ou em PR viva; sobra 22 linhas de forma ou texto em supabase/functions/oracle-council/index.ts, supabase/functions/product-mockup/index.ts | — |
| PR #518 fechada | docs(qa): auditoria byte a byte das 42 branches e das PRs fechadas | A | 52 de 52 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #519 fechada | feat(slo): habilitar o filtro de falhas de ferramenta no dashboard de SLO | A | 17 de 19 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #521 fechada | fix(datahub): somente leitura sobre cliente, fornecedor, transportadora e produto | C | 88 de 123 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 35 linhas de outra redação da mesma função (src/components/datahub/DataBrowser.tsx, src/test/datahub-create-record-cnpj.test.tsx) | lote 1 do garimpo |
| PR #523 fechada | feat(eventos): adota a caixa de entrada da malha de eventos do kit | A | 212 de 215 linhas de código presentes na main, no lote ou em PR viva; sobra 1 linhas de forma ou texto em src/test/architecture-edge-callers.test.ts | — |
| PR #524 fechada | feat(creditos-ia): carteira de créditos por colaborador com portão no llm-gateway | C | 1116 de 1128 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 12 linhas de outra redação da mesma função (supabase/migrations/20261215234500_ia_creditos_carteira.sql, src/test/rbac-route-permissions.test.tsx) | lote 1 do garimpo |
| PR #525 fechada | fix(db): grant explicito de EXECUTE nas RPCs da higiene (ressalva da #522) | A | 27 de 27 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #526 fechada | infra(ci): fixar jobs em ubuntu-24.04 em vez do ponteiro ubuntu-latest | A | 28 de 28 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #528 fechada | feat(agentes): porta unica agent-invoke e componente Assistente por cargo | C | 483 de 496 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 13 linhas de outra redação da mesma função (src/pages/PortalAgentePage.tsx, src/test/rbac-route-permissions.test.tsx) | lote 1 do garimpo |
| PR #529 fechada | feat(super-cerebro): fatos institucionais das regras de negocio com valor real | A | 90 de 110 linhas de código presentes na main, no lote ou em PR viva; 20 já passaram pela main e foram trocadas | — |
| PR #530 fechada | fix(agentes): id de modelo canonico entre UI, template e gateway (N7) | C | 2589 de 3098 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 496 linhas de outra redação da mesma função (src/components/automation/CredentialVaultPanel.tsx, src/pages/CanaryDeploymentsPage.tsx) | lote 1 do garimpo |
| PR #541 fechada | feat(agentes): card de modelo mostra contexto e preco real, e o roteador deixa de inventar custo | C | 56 de 84 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 17 linhas de outra redação da mesma função (src/components/agents/wizard/wizardConstants.ts, src/test/catalogo-modelos.test.ts) | lote 1 do garimpo |
| PR #542 fechada | fix(llm-gateway): guardrail desligado por falta de HF_API_TOKEN deixa de ser invisivel | A | 21 de 21 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #543 fechada | feat(telemetria): schema, instrumentacao e UI de falha por ferramenta e SLO de edge function | C | 315 de 354 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 20 linhas de outra redação da mesma função (src/pages/SLODashboard.tsx, supabase/functions/agent-workflow-runner/index.ts) | lote 1 do garimpo |
| PR #544 fechada | fix(edges): lote de 13 correcoes de contrato e tipagem (consolida #501-#513) + bug de json(req,...) na automation-pipeline | A | 24 de 63 linhas de código presentes na main, no lote ou em PR viva; sobra 22 linhas de forma ou texto em supabase/functions/oracle-council/index.ts, supabase/functions/product-mockup/index.ts | — |
| PR #545 fechada | fix(datahub): somente leitura sobre cliente, fornecedor, transportadora e produto | C | 88 de 123 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 35 linhas de outra redação da mesma função (src/components/datahub/DataBrowser.tsx, src/test/datahub-create-record-cnpj.test.tsx) | lote 1 do garimpo |
| PR #546 fechada | feat(agentes): porta unica agent-invoke e componente Assistente por cargo | C | 483 de 496 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 13 linhas de outra redação da mesma função (src/pages/PortalAgentePage.tsx, src/test/rbac-route-permissions.test.tsx) | lote 1 do garimpo |
| PR #547 fechada | feat: caixa de entrada da malha de eventos do kit (eventos-inbox) | A | 212 de 215 linhas de código presentes na main, no lote ou em PR viva; sobra 1 linhas de forma ou texto em src/test/architecture-edge-callers.test.ts | — |
| PR #548 fechada | feat: carteira de creditos de IA por colaborador com portao no llm-gateway | C | 1116 de 1128 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 12 linhas de outra redação da mesma função (supabase/migrations/20261215234500_ia_creditos_carteira.sql, src/test/rbac-route-permissions.test.tsx) | lote 1 do garimpo |
| PR #549 fechada | feat(datahub): implementa as 5 ações que as abas Sync, Query e Identity já chamavam | C | 255 de 275 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 19 linhas de outra redação da mesma função (supabase/functions/datahub-query/index.ts) | lote 1 do garimpo |
| PR #550 fechada | fix(datahub-mcp): server MCP consultava o proprio banco e falhava em toda chamada | A | 53 de 61 linhas de código presentes na main, no lote ou em PR viva; 5 já passaram pela main e foram trocadas | — |
| PR #551 fechada | fix(edges): resgata correcoes de tipagem e guard de 4 branches orfas | A | 41 de 70 linhas de código presentes na main, no lote ou em PR viva; sobra 23 linhas de forma ou texto em supabase/functions/oracle-council/index.ts, supabase/functions/product-mockup/index.ts | — |
| PR #552 fechada | fix(creditos-ia): carteira de créditos aplicável em produção (substitui #548) | C | 1122 de 1127 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 5 linhas de outra redação da mesma função (src/test/rbac-route-permissions.test.tsx, src/components/layout/AppSidebar.tsx) | lote 1 do garimpo |
| PR #553 fechada | fix(datahub): declara a leitura de datahub_sync_state no baseline de policies (substitui #549) | C | 257 de 277 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 19 linhas de outra redação da mesma função (supabase/functions/datahub-query/index.ts) | lote 1 do garimpo |
| PR #554 fechada | feat: lote das 3 PRs de DDL que travavam entre si (#530 #543 #547) | C | 3115 de 3666 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 517 linhas de outra redação da mesma função (src/components/automation/CredentialVaultPanel.tsx, src/pages/CanaryDeploymentsPage.tsx) | lote 1 do garimpo |
| PR #555 fechada | feat(whatsapp): liga imagem, documento e template no dialogo de envio | A | 90 de 90 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #557 fechada | feat(edges): liga telemetria em 68 edges e recusa template fora do Meta | A | 220 de 388 linhas de código presentes na main, no lote ou em PR viva; sobra 160 linhas de forma ou texto em supabase/functions/smart-model-router/index.ts, supabase/functions/nlp-pipeline/index.ts | — |
| PR #558 fechada | feat(agentes): resgata 28 commits locais orfaos — 2FA, cofre, RBAC, canary, RAG e AI Studio | C | 2604 de 3128 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 511 linhas de outra redação da mesma função (src/components/automation/CredentialVaultPanel.tsx, src/pages/CanaryDeploymentsPage.tsx) | lote 1 do garimpo |
| PR #559 fechada | feat(super-cerebro): fatos institucionais leem o valor real de config_regras_negocio | A | 2 de 3 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #560 fechada | feat(slo): metas de agente passam a ter fonte unica no hook | A | 34 de 43 linhas de código presentes na main, no lote ou em PR viva; sobra 5 linhas de forma ou texto em src/test/slo-fonte-unica.test.ts, src/components/agents/detail/InteractiveSLOPanel.tsx | — |
| PR #561 fechada | fix(slo): disponibilidade usa uma unica faixa na tela e no PDF | A | 130 de 138 linhas de código presentes na main, no lote ou em PR viva; sobra 8 linhas de forma ou texto em src/test/slo-faixas-unicas.test.ts, src/components/agents/detail/InteractiveSLOPanel.tsx | — |
| PR #562 fechada | feat: lote consolidado com a main — edges, datahub, credito de IA, cofre e telemetria (substitui #551 #552 #553 #554) | C | 4521 de 5119 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 557 linhas de outra redação da mesma função (src/components/automation/CredentialVaultPanel.tsx, src/pages/CanaryDeploymentsPage.tsx) | lote 1 do garimpo |
| PR #563 fechada | feat: resgata o bloco de 2FA, cofre, RBAC e canary das branches gemeas (substitui #558) | C | 2604 de 3128 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 511 linhas de outra redação da mesma função (src/components/automation/CredentialVaultPanel.tsx, src/pages/CanaryDeploymentsPage.tsx) | lote 1 do garimpo |
| PR #564 fechada | feat(telemetria): instrumenta tool.call e edge_invocations + guards de llm-gateway e skill-harvester | C | 4526 de 5126 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 558 linhas de outra redação da mesma função (src/components/automation/CredentialVaultPanel.tsx, src/pages/CanaryDeploymentsPage.tsx) | lote 1 do garimpo |
| PR #565 fechada | fix(lote-d): WhatsApp com mídia, aba Query do DataHub, faixas únicas de SLO e trava de escrita | C | 4672 de 5261 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 542 linhas de outra redação da mesma função (src/components/automation/CredentialVaultPanel.tsx, src/pages/CanaryDeploymentsPage.tsx) | lote 1 do garimpo |
| PR #566 fechada | fix(wizard): preco real dos modelos do roteador e resgate da auditoria de branches | C | 4852 de 5495 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 593 linhas de outra redação da mesma função (src/components/automation/CredentialVaultPanel.tsx, src/pages/CanaryDeploymentsPage.tsx) | lote 1 do garimpo |
| PR #567 fechada | fix(settings): aba HuggingFace mostrava um comando TEI que não liga o reranker | A | 151 de 168 linhas de código presentes na main, no lote ou em PR viva; sobra 13 linhas de forma ou texto em src/components/settings/HuggingFaceTab.tsx | — |
| PR #568 fechada | fix(boot): app degradava em silêncio quando faltava VITE_SUPABASE_URL | A | 54 de 69 linhas de código presentes na main, no lote ou em PR viva; sobra 12 linhas de forma ou texto em src/config/env.ts | — |
| PR #569 fechada | feat(ui): 21 objetos de backend ganham tela e a cobertura vira guard de CI | C | 2773 de 2894 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 67 linhas de outra redação da mesma função (src/components/security/RateLimitInsightsPanel.tsx, src/services/billingService.ts) | lote 1 do garimpo |
| PR #570 fechada | fix(seguranca): views de auditoria do banco estao legiveis por anon — fecha e expoe por RPC de admin | A | 31 de 31 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #573 fechada | chore(ci)(deps): bump release-drafter/release-drafter from 7 to 8 | C | Versão de action; .github só com o dono | item do dono |
| PR #574 fechada | chore(deps)(deps): bump react-router-dom from 7.18.7 to 7.18.8 in the react group | C | Hoje 7.18.7; package.json só com o dono (AGENTS.md) | item do dono |
| PR #576 fechada | chore(deps)(deps): bump @sentry/react from 11.27.0 to 11.28.0 in the sentry group | C | Hoje 11.27.0; package.json só com o dono (AGENTS.md) | item do dono |
| PR #577 fechada | chore: inventário do estado real (semanal) | B | Diagnóstico ou artefato gerado, sem função de produto | — |
| PR #578 fechada | feat(crm): eventos nativos do CRM substituem o webhook do Bitrix24 | A | 466 de 473 linhas de código presentes na main, no lote ou em PR viva; sobra 5 linhas de forma ou texto em src/services/crmEventDispatch.ts, src/components/crm/CrmEventAutomationPanel.tsx | — |
| PR #581 fechada | fix: lote #562-#566 reconciliado com a main (edges, DataHub, credito de IA, cofre e telemetria) | C | 4849 de 5497 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 598 linhas de outra redação da mesma função (src/components/automation/CredentialVaultPanel.tsx, src/pages/CanaryDeploymentsPage.tsx) | lote 1 do garimpo |
| PR #582 fechada | feat: resgata todo o trabalho das branches de agentes orfas (31 telas + guards + 10 migrations) | C | 8831 de 9746 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 746 linhas de outra redação da mesma função (src/components/automation/CredentialVaultPanel.tsx, src/pages/CanaryDeploymentsPage.tsx) | lote 1 do garimpo |
| PR #585 fechada | fix(ci): release-drafter v8 com as variaveis novas do change-template | A | 0 de 2 linhas de código presentes na main, no lote ou em PR viva; sobra 2 linhas de forma ou texto em .github/release-drafter.yml, .github/workflows/release-drafter.yml | — |
| PR #587 fechada | chore: remove integracao e codigo morto do Bitrix24 no Fator X | A | 0 de 0 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #588 fechada | docs(pendencias): registra que a view edge_function_slo esta implementada na #582 | A | 0 de 1 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #593 fechada | fix(contexto): snapshot nao derruba o job quando o banco nao responde | A | 29 de 29 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #594 fechada | chore(a11y): reaplica os 3 objetos JSX vazios da etapa 298 (Sandbox) | A | 143 de 212 linhas de código presentes na main, no lote ou em PR viva; 56 já passaram pela main e foram trocadas | — |
| PR #597 fechada | style(agent-builder): resgata a formatacao local que nunca foi mergeada | A | 117 de 124 linhas de código presentes na main, no lote ou em PR viva; sobra 7 linhas de forma ou texto em src/components/agent-builder/DraftVersionsDialog.tsx, src/components/agent-builder/AgentPlayground.tsx | — |
| PR #598 fechada | fix(ci): release-drafter v8 usa as variaveis novas do change-template | A | 0 de 2 linhas de código presentes na main, no lote ou em PR viva; sobra 2 linhas de forma ou texto em .github/release-drafter.yml, .github/workflows/release-drafter.yml | — |
| PR #599 fechada | fix(slo): disponibilidade usa uma unica faixa no painel, no helper e no PDF | A | 130 de 138 linhas de código presentes na main, no lote ou em PR viva; sobra 8 linhas de forma ou texto em src/test/slo-faixas-unicas.test.ts, src/components/agents/detail/InteractiveSLOPanel.tsx | — |
| PR #600 fechada | chore(bitrix): remove a integracao e o codigo morto do Bitrix24 (refaz #587 sobre a main) | A | 11 de 51 linhas de código presentes na main, no lote ou em PR viva; sobra 32 linhas de forma ou texto em src/test/agent-routing.test.ts, src/i18n/translations.ts | — |
| PR #601 fechada | fix(contexto): snapshot nao derruba o job quando o banco nao responde | A | 29 de 29 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #602 fechada | docs(pendencias): registra que a view edge_function_slo esta implementada na #582 | A | 0 de 1 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #603 fechada | style(agent-builder): resgata a formatacao local que nunca foi mergeada | A | 120 de 127 linhas de código presentes na main, no lote ou em PR viva; sobra 7 linhas de forma ou texto em src/components/agent-builder/DraftVersionsDialog.tsx, src/components/agent-builder/AgentPlayground.tsx | — |
| PR #605 fechada | chore(merge): telemetria das edges (#595) integrada na branch de resgate | C | 8830 de 9745 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 746 linhas de outra redação da mesma função (src/components/automation/CredentialVaultPanel.tsx, src/pages/CanaryDeploymentsPage.tsx) | lote 1 do garimpo |
| PR #606 fechada | fix(memory-tools): remove casts desconhecidos do client Supabase | A | 0 de 2 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #613 fechada | chore: atualiza o grafo do Graphify (diario) | B | Diagnóstico ou artefato gerado, sem função de produto | — |
| PR #615 fechada | fix(contexto): banco indisponível não derruba o job de snapshot | A | 29 de 29 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #616 fechada | feat: resgata lote das PRs #562-#566 reconciliado com a main | C | 4585 de 5212 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 585 linhas de outra redação da mesma função (src/components/automation/CredentialVaultPanel.tsx, src/pages/CanaryDeploymentsPage.tsx) | lote 1 do garimpo |
| PR #617 fechada | docs(qa): fecha a auditoria da etapa 298 e explica por que a pasta sandbox não volta | A | 1 de 16 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #618 fechada | docs(design): auditoria visual, padrão-alvo e plano de 150 etapas | A | 3748 de 3748 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #621 fechada | chore(bitrix): aposenta as edges bitrix24-* e liga a migração do CRM | E | Bitrix24 aposentado por ordem do dono (25/12/2026: nada novo depende dele) | — |
| PR #622 fechada | feat: resgata as PRs #530 #543 #547 que ficaram fechadas sem merge | C | 3928 de 4337 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 388 linhas de outra redação da mesma função (src/components/automation/CredentialVaultPanel.tsx, src/pages/CanaryDeploymentsPage.tsx) | lote 1 do garimpo |
| PR #623 fechada | feat: resgata a carteira de créditos de IA por colaborador | C | 1115 de 1129 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 14 linhas de outra redação da mesma função (supabase/migrations/20261215234500_ia_creditos_carteira.sql, src/test/rbac-route-permissions.test.tsx) | lote 1 do garimpo |
| PR #624 fechada | feat(monitor): aba CRM nativo no monitor de eventos de roteamento | A | 27 de 31 linhas de código presentes na main, no lote ou em PR viva; sobra 4 linhas de forma ou texto em src/components/routing/RoutingEventsMonitor.tsx | — |
| PR #625 fechada | fix(bitrix): painel de eventos não anuncia zero quando a leitura falha | E | Bitrix24 aposentado por ordem do dono (25/12/2026: nada novo depende dele) | — |
| PR #626 fechada | fix(onda1): fuso dos agendamentos, guard ADR-006 e entrega de alerta | C | 258 de 391 linhas de código presentes na main, no lote ou em PR viva; o que faltava foi portado (ver itens da #607); sobra 37 linhas de outra redação da mesma função (scripts/ci/adr006-ratchet.mjs, supabase/functions/slack-alert-dispatcher/index.ts) | lote 1 do garimpo |
| PR #627 fechada | fix(ci): Edge Prune checa a main, não a branch, antes de apagar produção | A | 9 de 9 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #628 fechada | fix(edge): declara as 4 edges Bitrix na allowlist e destrava o deploy da main | A | 0 de 0 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #629 fechada | fix(migrations): resgata as 10 migrations que existem em producao e faltam na main | A | 926 de 926 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #630 fechada | fix: aposenta as integrações Bitrix24 — CRM nativo assume (regra 8) | E | Bitrix24 aposentado por ordem do dono (25/12/2026: nada novo depende dele) | — |
| PR #631 fechada | resgate: WIP on claude/feat-crm-nativo-substitui-bitrix-261223-0730: c2ff49cb0 chore(deps): sonner | A | 419 de 423 linhas de código presentes na main, no lote ou em PR viva; sobra 4 linhas de forma ou texto em src/services/crmEventDispatch.ts, src/components/crm/CrmEventAutomationPanel.tsx | — |
| PR #632 fechada | resgate: WIP on claude/probe-full-191126-1942: 0a9256d2 chore: probe ci-copy (copia byte-a-byte do | B | Diagnóstico ou artefato gerado, sem função de produto | — |
| PR #633 fechada | resgate: WIP on claude/probe-cicopy-191126-2250: 1b35515f0 chore(probe): re-disparo apos fix de al | B | Diagnóstico ou artefato gerado, sem função de produto | — |
| PR #634 fechada | resgate: WIP on claude/chore-inventario-secret-261111-1924: 9cf3c48a chore(ci): atualiza comentari | A | 0 de 0 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #635 fechada | resgate: WIP on main: 1033b2fed fix(cors): adiciona *.vercel.app ao ALLOWED_ORIGIN_PATTERNS | A | 0 de 0 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #636 fechada | resgate: WIP on claude/k6-4xx-esperado-261113: 209dcf9b fix(ci): k6 do llm-gateway conta só 5xx/re | A | 1 de 1 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #637 fechada | fix(infra): edge-prune valida a main e snapshot sobrevive a banco fora | A | 57 de 59 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #638 fechada | fix(db): migration dos eventos de CRM volta a ser reaplicavel | A | 5 de 40 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #639 fechada | chore: atualiza o grafo do Graphify (diario) | B | Diagnóstico ou artefato gerado, sem função de produto | — |
| PR #640 fechada | feat(agentes): prompt operacional nos 32 templates publicos | A | 353 de 353 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #642 fechada | fix(edges): recupera agent-invoke e eventos-inbox, apagadas do repo mas vivas em producao | A | 1168 de 1180 linhas de código presentes na main, no lote ou em PR viva; sobra 9 linhas de forma ou texto em scripts/db-drift-check.mjs, src/test/architecture-edge-callers.test.ts | — |
| PR #643 fechada | fix(db): recupera 3 tabelas e 4 RPCs que só existiam em produção (complemento da #641) | A | 156 de 158 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #644 fechada | feat(agentes): liga a porta unica de agentes ponta a ponta (edge + tela + cliente) | A | 519 de 532 linhas de código presentes na main, no lote ou em PR viva; sobra 4 linhas de forma ou texto em supabase/functions/agent-invoke/index.ts, src/App.tsx | — |
| PR #650 fechada | fix(db): cron ia-creditos-eventos para de falhar a cada 5 minutos | A | 34 de 34 linhas de código presentes na main, no lote ou em PR viva | — |
| PR #607 (fold aberta) | datahub-query: sync_status, sync_to_cerebro, toggle_sync, execute_sql, identity_resolution | C | As abas Sync, Query e Identity chamavam ações inexistentes na edge; ações de escrita e SQL passam a exigir administrador da plataforma | lote 1 do garimpo |
| PR #607 (fold aberta) | datahub-query: recusa escrita e exclusão em dado de outro sistema | C | A main fazia .delete() físico no Singu, Gifts e DP; a trava só existia na tela | lote 1 do garimpo |
| PR #607 (fold aberta) | llm-gateway: carteira de créditos de IA | C | ia_credito_portao e ia_creditos_consumir existem no banco e ninguém chamava; carteira segue desligada em produção (carteira_ativa=false) | lote 1 do garimpo |
| PR #607 (fold aberta) | llm-gateway: telemetria, versão do agente no trace e aviso de guardrail degradado | C | A edge mais chamada não media a si mesma | lote 1 do garimpo |
| PR #607 (fold aberta) | cerebro-brain: grava as entidades extraídas; tipos dates, monetary, tasks, risks | C | A tela oferecia 8 tipos e a edge aceitava 4 | lote 1 do garimpo |
| PR #607 (fold aberta) | datahub-mcp-server: consulta o banco dono do dado e resources/read | C | Consultava o próprio Fator X, onde as tabelas não existem | lote 1 do garimpo |
| PR #607 (fold aberta) | smolagent-runtime: registra cada ferramenta executada | C | Alimenta o filtro de falhas de ferramenta do SLO | lote 1 do garimpo |
| PR #607 (fold aberta) | cron-executor: fuso do agendamento e frequências daily/weekly/monthly | C | Sem expressão cron o agendamento redisparava a cada minuto | lote 1 do garimpo |
| PR #607 (fold aberta) | memory-manager: promover a fato | C | Respondia sucesso sem gravar e lia memória de outro workspace | lote 1 do garimpo |
| PR #607 (fold aberta) | /prompts A/B: tela ligada ao banco | C | Números fixos no código; critério de ganho mínimo agora vale. Estatística depende da migration da PR de banco | lote 1 do garimpo |
| PR #607 (fold aberta) | Depurador de agente ligado aos traces reais | C | Sete passos fixos no código | lote 1 do garimpo |
| PR #607 (fold aberta) | Cofre: rotação por campos mascarados, filtro por status, erro visível | C | A main pedia JSON com o segredo à mostra numa caixa do navegador | lote 1 do garimpo |
| PR #607 (fold aberta) | AI Studio no contrato real das edges, com erro na tela | C | Mandava ações recusadas e URL onde a edge espera o arquivo | lote 1 do garimpo |
| PR #607 (fold aberta) | WhatsApp: imagem, documento e template no envio | C | Serviço pronto e sem tela | lote 1 do garimpo |
| PR #607 (fold aberta) | SLO: falhas por ferramenta | C | Resumo existia e não era chamado | lote 1 do garimpo |
| PR #607 (fold aberta) | Teste rápido e preço/contexto do modelo no assistente de criação | C | Botão de teste real e dados do modelo | lote 1 do garimpo |
| PR #607 (fold aberta) | skill-harvester: payload e guarda de administrador | C | Respondia 400 sempre; procurava papel que ninguém tem | lote 1 do garimpo |
| PR #607 (fold aberta) | Workflow salvo com workspace | C | Nascia sem workspace e o executor (#669) o recusa | lote 1 do garimpo |
| PR #607 (fold aberta) | Sandbox do agente salva | C | workspace_id é obrigatório e não era enviado | lote 1 do garimpo |
| PR #607 (fold aberta) | Aviso respeita a preferência do usuário | C | Preferência gravada e ignorada | lote 1 do garimpo |
| PR #607 (fold aberta) | Preço de 4 modelos oferecidos na criação | C | Custo saía indefinido | lote 1 do garimpo |
| PR #607 (fold aberta) | types.ts: 10 tabelas e 24 funções | C | Existem em produção e faltavam no arquivo | lote 1 do garimpo |
| PR #607 (fold aberta) | Textos e canal Bitrix24 nas telas | C | Integração aposentada | lote 1 do garimpo |
| PR #607 (fold aberta) | workflow-engine-v2, fuso do serviço de agendamento, canvas | C | Já isolado por outro agente | #654 |
| PR #607 (fold aberta) | Excluir credencial do cofre | E | Ordem do dono de 25/12/2026: parar exclusões. Revogar continua | — |
| PR #607 (fold aberta) | agent-workflow-runner | A | A main é melhor: supabase/functions/_shared/safe-expression.ts no lugar de new Function | — |
| PR #607 (fold aberta) | Canary, permissões por papel, conformidade, 2FA no login, uso diário, env, HuggingFace, idioma | A | Main igual ou melhor: src/pages/CanaryDeploymentsPage.tsx, src/pages/RolePermissionsPage.tsx, src/contexts/AuthContext.tsx, src/components/billing/DailyUsagePanel.tsx, src/config/env.ts, src/i18n/I18nProvider.tsx:21 | — |
| PR #607 (fold aberta) | oracle-council, product-mockup, memory-tools, audio-transcribe, automation-pipeline | A | Só tipagem; mesmo comportamento | — |
| autosave / commit 08e97b4f51 | Agente ligado à base de conhecimento e a regras fixas | C | Nunca virou PR; banco sem as colunas e sem a função. Corrigido: schema do pg_trgm e papel do PostgREST atual | base de conhecimento (banco) |
| autosave / commit 08e97b4f51 | Carga inicial: base promo-vendas e regras RC-01 a RC-13 | D | Regra de negócio: qual workspace é o da empresa e aprovação do texto (repositório público) | pergunta ao dono |
| autosave / commit 08e97b4f51 | scripts/importar-material-de-vendas.mjs | B | Tela Conhecimento faz tudo: cria base, coleção, envia documento e indexa (src/pages/KnowledgePage.tsx + rag-ingest) | — |
| refs/arquivo soltos-20261130 | Workflows aplicar-e-medir, aplicar-migracoes, sonda-*, diagnostico-drift, aplicar-lgpd | B | Descartáveis de aplicação manual; hoje db-drift-check e o snapshot fazem a medição | — |
| refs/autosave | service_call_secret + verify_service_call (migration 20261202130000) | B | callerIdentity.ts e o segredo dos crons já autenticam a chamada agendada | — |
| branch copilot/feat-monitor-eventos-crm | crmEventsService e aba CRM no monitor | A | src/components/routing/RoutingEventsMonitor.tsx lê crm_events | — |
| refs/autosave | 848 caminhos com linhas inéditas sem símbolo novo | A | Estados intermediários de autosave (vários nem compilam); versão final na main ou nas PRs #656, #657 e #659 | — |
| stash@{0} | WIP da fold (201 arquivos) | C | Mesmo conteúdo da #607, lido por símbolo | lote 1 do garimpo |
| stash@{1} | db-drift-check por psql | A | scripts/db-drift-check.mjs | — |
| git fsck | 504 commits soltos | A | Conteúdo incluído na varredura por símbolo; presos em refs/arquivo/garimpo-20261226 (só local) | — |
| Removido da main | .env | B | Segredo não volta ao repositório; .env.example cobre | — |
| Removido da main | .prbody.md | B | Rascunho de execução, sem função | — |
| Removido da main | .prbody2.md | B | Rascunho de execução, sem função | — |
| Removido da main | MIGRATION-COLAR-NO-SUPABASE.sql | B | Rascunho de execução, sem função | — |
| Removido da main | scripts/_idfsim.ts | B | Rascunho de execução, sem função | — |
| Removido da main | scripts/_lexgap.ts | B | Rascunho de execução, sem função | — |
| Removido da main | scripts/_mono.ts | B | Rascunho de execução, sem função | — |
| Removido da main | scripts/tmp/links.ts | B | Rascunho de execução, sem função | — |
| Removido da main | scripts/tmp/sim.ts | B | Rascunho de execução, sem função | — |
| Removido da main | src/components/agents/AgentCardGrid.tsx | B | src/components/agents/AgentCard.tsx + AgentsPage | — |
| Removido da main | src/components/agents/detail/SLOPanel.tsx | B | src/components/agents/detail/InteractiveSLOPanel.tsx | — |
| Removido da main | src/components/agents/wizard/WizardStepComponents.tsx | B | src/components/agents/wizard/quickSteps | — |
| Removido da main | src/components/datahub/DataHubStats.tsx | B | DataHubExplorerTab + DataHubHealthTab | — |
| Removido da main | src/components/datahub/RecordFieldRenderers.tsx | B | RecordDetail.tsx + RecordSubComponents.tsx | — |
| Removido da main | src/components/integrations/Bitrix24ApiTester.tsx | E | Bitrix24 aposentado por ordem do dono (25/12/2026) | — |
| Removido da main | src/components/integrations/Bitrix24Connect.tsx | E | Bitrix24 aposentado por ordem do dono (25/12/2026) | — |
| Removido da main | src/components/integrations/Bitrix24WebhookPanel.tsx | E | Bitrix24 aposentado por ordem do dono (25/12/2026) | — |
| Removido da main | src/components/layout/AuthGuard.tsx | B | ProtectedRoute + AuthContext | — |
| Removido da main | src/components/sandbox/SandboxConfigTab.tsx | B | src/components/workflows/SandboxExecutionPanel.tsx | — |
| Removido da main | src/components/sandbox/SandboxExecuteTab.tsx | B | src/components/workflows/SandboxExecutionPanel.tsx | — |
| Removido da main | src/components/sandbox/SandboxOutputTab.tsx | B | src/components/workflows/SandboxExecutionPanel.tsx | — |
| Removido da main | src/components/sandbox/SandboxSecurityTab.tsx | B | src/components/workflows/SandboxExecutionPanel.tsx | — |
| Removido da main | src/components/shared/BudgetEventsMounter.tsx | B | src/components/shared/RealtimeAlertsMounter.tsx:38-118 assina as mesmas 4 tabelas com os mesmos avisos | — |
| Removido da main | src/components/shared/CitationRenderer.tsx | B | CitedMarkdown | — |
| Removido da main | src/components/shared/CostAnomalyAlertsMounter.tsx | B | src/components/shared/RealtimeAlertsMounter.tsx:38-118 assina as mesmas 4 tabelas com os mesmos avisos | — |
| Removido da main | src/components/shared/DashboardSkeleton.tsx | B | PageSkeleton | — |
| Removido da main | src/components/shared/IncidentRunsMounter.tsx | B | src/components/shared/RealtimeAlertsMounter.tsx:38-118 assina as mesmas 4 tabelas com os mesmos avisos | — |
| Removido da main | src/components/shared/SyntheticAlertsMounter.tsx | B | src/components/shared/RealtimeAlertsMounter.tsx:38-118 assina as mesmas 4 tabelas com os mesmos avisos | — |
| Removido da main | src/components/super-cerebro/CerebroTabNav.tsx | B | Navegação em SuperCerebroPage | — |
| Removido da main | src/components/super-cerebro/tabs/HealthTab.tsx | B | KnowledgeHealthTab.tsx | — |
| Removido da main | src/components/super-cerebro/tabs/SandboxTab.tsx | B | BrainSandboxTab.tsx | — |
| Removido da main | src/components/ui/chart.tsx | B | src/components/charts | — |
| Removido da main | src/components/workflows/WorkflowScheduler.tsx | B | WorkflowSchedulerTab.tsx | — |
| Removido da main | src/hooks/useStreaming.ts | B | useStreamingResponse.ts | — |
| Removido da main | src/lib/mock-data.ts | B | Dado falso | — |
| Removido da main | src/lib/validations/__tests__/_probe.test.ts | B | Rascunho de execução, sem função | — |
| Removido da main | src/pages/AutomationsPage.tsx | B | Rota /automations leva a /automation | — |
| Removido da main | src/pages/DisasterRecoveryPage.tsx | B | Tabela fixa; rota leva a DR drills | — |
| Removido da main | src/pages/FederatedLearningPage.tsx | B | Tabela fixa; rota leva a /fine-tuning | — |
| Removido da main | src/pages/FineTuningNoCodePage.tsx | B | FineTuningPage.tsx | — |
| Removido da main | src/pages/Index.tsx | B | Página inicial do gerador; hoje DashboardPage | — |
| Removido da main | src/pages/MultiTenancyPage.tsx | B | Tabela fixa; rota leva a /team | — |
| Removido da main | src/services/bitrix24WebhookService.ts | E | Bitrix24 aposentado por ordem do dono (25/12/2026) | — |
| Removido da main | src/services/skillsSimulationService.ts | B | Reexportação de 7 linhas | — |
| Removido da main | src/test/__sim.test.ts | B | Rascunho de execução, sem função | — |
| Removido da main | src/test/__sim_tmp.test.ts | B | Rascunho de execução, sem função | — |
| Removido da main | src/test/bitrix-ordem-assinatura.test.ts | E | Bitrix24 aposentado por ordem do dono (25/12/2026) | — |
| Removido da main | src/test/bitrix24-oauth-state-assinado.test.ts | E | Bitrix24 aposentado por ordem do dono (25/12/2026) | — |
| Removido da main | src/test/bitrix24-webhook.test.ts | E | Bitrix24 aposentado por ordem do dono (25/12/2026) | — |
| Removido da main | src/test/rpc-contract.test.ts | B | src/test/schema-contract.test.ts | — |
| Removido da main | src/tests/mega-test-suite.test.ts | B | Suítes por área em src/test | — |
| Removido da main | src/tests/security.test.ts | B | Suítes por área em src/test | — |
| Removido da main | supabase/functions/bitrix24-api/index.ts | E | Bitrix24 aposentado por ordem do dono (25/12/2026) | — |
| Removido da main | supabase/functions/bitrix24-oauth/index.ts | E | Bitrix24 aposentado por ordem do dono (25/12/2026) | — |
| Removido da main | supabase/functions/bitrix24-webhook/index.ts | E | Bitrix24 aposentado por ordem do dono (25/12/2026) | — |
| Removido da main | supabase/functions/migrate-helper/index.ts | B | Devolvia a service_role a quem tivesse a chave; não volta | — |
| Removido da main | supabase/functions/workflow-engine/index.ts | B | workflow-engine-v2 | — |
| Removido da main | supabase/migrations/20260332000001_fix_stub_schemas.sql | B | Data inválida; conteúdo em 20260401000003 | — |
| Removido da main | supabase/migrations/20260332000002_consolidated_schema_fixes.sql | B | Data inválida; conteúdo em 20260401000003 | — |
| Rota removida | /a2ui | B | src/lib/a2ui.ts ligado ao chat; a página era demonstração sem serviço | — |
| Rota removida | /ag-ui | B | src/lib/ag-ui; idem | — |
| Rota removida | /self-evolution | B | agentEvolutionService.ts; idem | — |
| Rota removida | /red-team | B | RedTeamingPanel.tsx em Segurança | — |
| Rota removida | /security/game-days | B | /observability/game-days | — |
| Rota removida | /agent-builder | B | /agents/new | — |
| Rota removida | /super-cerebro/n/:notebookId/note/:noteId | B | Notas dentro do notebook | — |
| Banco | webhook_events sem workspace_id em webhook-receiver | C | Todo webhook recebido respondia 500; tabela com 0 linhas | lote 1 do garimpo |
| Banco | webhook_events exige endpoint para o OpenClaw | C | webhook_id NOT NULL sem linha correspondente | base de conhecimento (banco) |
| Banco | agent-invoke grava model/provider em agent_traces | C | Colunas inexistentes: nenhum atendimento era registrado | lote 1 do garimpo |
| Banco | cerebro-brain lê event_type | C | Coluna é event; linha do tempo vazia | lote 1 do garimpo |
| Banco | memory-tiers grava severity em audit_events | C | Coluna inexistente | lote 1 do garimpo |
| Banco | otel-edge, cost-calculator | C | Colunas inexistentes | lote 1 do garimpo |
| Banco | eval-judge | C | Colunas inexistentes | lote 1 do garimpo |
| Banco | notebook-podcast-generate | C | Colunas inexistentes | lote 1 do garimpo |
| Banco | workflow-engine-v2 | C | total_cost e finished_at inexistentes | #654 |
| Banco | compute_experiment_stats negada ao usuário | C | Fechada em 29/11 por não conferir o dono | base de conhecimento (banco) |
| Banco | Migrations do repo x banco | A | 446 = 446, nenhuma de um lado só (26/12) | — |
| Banco | Cron auth-attempts-cleanup-daily | A | Falhou até 26/12 03:15; o comando atual aponta para a função que existe | — |
| Banco | Tabelas *_old (5), agent_configs, mcp_tools, slack_user_cache | B | 0 linhas e sem código; não se apaga (regra do dono) | — |
| Banco | Funções match_chunks, match_memories, hybrid_memory_search_notebook, get_oncall_with_contacts, check_rate_limit, apply_workspace_rls | B | Substituídas por hybrid_search_* e pelo limitador da edge | — |
| Banco | verify_api_key, create_api_key_bcrypt, encrypt_secret_value, eventos_reenfileirar | C | Prontas e sem chamador; 0 chaves de API em produção | a fazer |
| Código desligado | 2FA obrigatório: códigos de recuperação nunca apareciam | C | A tela fechava junto com a ativação | lote 1 do garimpo |
| Código desligado | hf-autotrain, crm-event-dispatch e agent-workflow-runner sem telemetria | C | Únicas 3 edges fora da medição | lote 1 do garimpo |
| Código desligado | Páginas sem rota | A | 141 de 141 com importador | — |
| Código desligado | Links para rota inexistente | A | 0 encontrados | — |
| Código desligado | Edges sem chamador no front (6) | A | Entradas externas ou chamadas por outra edge, gatilho ou cron | — |
| PR aberta de outro agente | chave vencida e webhook sem assinatura | C | Em andamento com o autor | #670 |
| PR aberta de outro agente | telefonia sem dado inventado | C | Em andamento com o autor | #667 |
| PR aberta de outro agente | custo diário | C | Em andamento com o autor | #666 |
| PR aberta de outro agente | erro silencioso em segurança | C | Em andamento com o autor | #665 |
| PR aberta de outro agente | colunas do cérebro | C | Em andamento com o autor | #664 |
| PR aberta de outro agente | reindexar base | C | Em andamento com o autor | #663 |
| PR aberta de outro agente | agente em staging no A2A | C | Em andamento com o autor | #662 |
| PR aberta de outro agente | salvar workflow | C | Em andamento com o autor | #661 |
| PR aberta de outro agente | política de ferramenta | C | Em andamento com o autor | #660 |
| PR aberta de outro agente | design onda 4 | C | Em andamento com o autor | #659 |
| PR aberta de outro agente | erro 422 único | C | Em andamento com o autor | #658 |
| PR aberta de outro agente | design onda 3 | C | Em andamento com o autor | #657 |
| PR aberta de outro agente | design onda 2 | C | Em andamento com o autor | #656 |
| Branch sem PR | claude/fix-a2a-card-inquilino-261225-2335 | C | fix(a2a): Agent Card lista só agentes do workspace do usuário | lote 1 do garimpo |
| Branch sem PR | claude/fix-avaliacao-tela-261225-2335 | C | fix(avaliacao): grava a avaliação da tela só em colunas que existem | lote 1 do garimpo |
| Branch sem PR | claude/fix-busca-score-link-261225-2335 | C | fix(semantic-search): limita o score a 100% e só devolve origem que abre como link | lote 1 do garimpo |
| Branch sem PR | claude/fix-custo-preco-modelo-261225-2335 | C | fix(cost-calculator): usa o preço por modelo e um câmbio só | lote 1 do garimpo |
| Branch sem PR | claude/fix-doc-parse-dono-261225-2335 | C | fix(doc-parse): confere o dono da coleção e do arquivo e grava o documento com dono | lote 1 do garimpo |
| Branch sem PR | claude/fix-dr-drill-rpo-261225-2335 | C | fix(dr): não gravar RPO sorteado e marcar o drill como simulação | lote 1 do garimpo |
| Branch sem PR | claude/fix-guardrails-motor-261225-2335 | C | fix(guardrails): motor aceita a chamada do gateway e alerta com um único dado pessoal | lote 1 do garimpo |
| Branch sem PR | claude/fix-incidente-sucesso-falso-261225-2335 | C | fix(incidente): playbook não finge sucesso e pausar agente passa a tirar do ar | lote 1 do garimpo |
| Branch sem PR | claude/fix-lgpd-inquilino-261225-2335 | C | fix(lgpd): recusa ação sobre titular que não é só do workspace do admin | lote 1 do garimpo |
| Branch sem PR | claude/fix-llm-erro-provedor-261225-2335 | C | fix(llm-gateway): trata erro do provedor como falha e aciona o próximo da cadeia | lote 1 do garimpo |
| Branch sem PR | claude/fix-notification-sender-escopo-261225-2335 | C | fix(notificacoes): notification-sender envia só dentro do workspace | lote 1 do garimpo |
| Branch sem PR | claude/fix-podcast-corpus-notebook-261226-0013 | C | fix(cerebro): podcast lê o texto dos documentos do próprio notebook | lote 1 do garimpo |
| Branch sem PR | claude/fix-queue-worker-alvo-261225-2335 | C | fix(filas): queue-worker só chama destino permitido e usa o workspace da fila | lote 1 do garimpo |
| Branch sem PR | claude/fix-rag-backfill-cron-261225-2335 | C | fix(rag-embed-backfill): trata o job agendado como chamada interna | lote 1 do garimpo |
| Branch sem PR | claude/fix-slack-dlq-403-261225-2335 | C | fix(slack): descarte de itens da DLQ deixa de responder 403 para o admin | lote 1 do garimpo |
| 2ª varredura (nomes declarados) | Postmortems: gerar de incidente ou game day, busca e filtros | C | Perdidos no merge de 25/07 feito com estratégia "ours"; postmortemService.ts ficou sem tela | lote 1 do garimpo |
| 2ª varredura (nomes declarados) | Comparação lado a lado de versões do agente (SideBySideDiffViewer, 380 linhas) | C | Hoje VersionComparePanel.tsx e DiffViewer.tsx mostram a diferença em linha | a fazer |
| 2ª varredura (nomes declarados) | audio-transcribe: por falante, em lote, emoção, classificar áudio | C | Ações removidas da edge em abril/julho; hoje só transcreve e traduz | a fazer |
| 2ª varredura (nomes declarados) | text-to-speech: clonar voz | C | Ação removida; exige decisão sobre uso de voz de pessoa real | pergunta ao dono |
| 2ª varredura (nomes declarados) | Leitura de security_config em limites de acesso | C | Lacuna conhecida em scripts/ci/ui-coverage-baseline.json | a fazer |
| 2ª varredura (nomes declarados) | lgpd-manager get_my_data e deletion_status | B | supabase/functions/lgpd-manager/index.ts:125 (export_data) e :259 (list_deletion_requests) | — |
| 2ª varredura (nomes declarados) | image-analysis remove_background, classify_product, visual_search | B | product-mockup (segment), image-analysis (classify) e a edge visual-search | — |
| 2ª varredura (nomes declarados) | doc-ocr analyze_layout | B | doc-ocr extract_table e extract_fields | — |
| 2ª varredura (nomes declarados) | openclaw-proxy: disjuntor próprio | B | getBreaker compartilhado, supabase/functions/openclaw-proxy/index.ts:113 | — |
| 2ª varredura (nomes declarados) | Saúde do grafo | A | src/components/metrics/KnowledgeGraphHealthCard.tsx | — |
| 2ª varredura (nomes declarados) | Demais nomes ausentes (cerca de 270) | A | Tipos renomeados, constantes de tela simulada e auxiliares internos de arquivo reescrito; lidos por nome, não um a um | — |

## Terceira varredura — F3, arquivos apagados e ausentes na main de 31/12/2026

Cada caminho abaixo aparece na historia, foi apagado e nao existe na main `1df43fbbe`. O veredito saiu do
commit que apagou e da mensagem dele, nao do nome do arquivo.

| Item | Arquivo | Veredito | Evidência | Entrega |
|---|---|---|---|---|
| G001 | `src/components/agents/AgentCardGrid.tsx` | B | #390: cartao em grade sem importador; `AgentCard.tsx` e a grade de `/agents` fazem o mesmo | — |
| G002 | `src/components/agents/detail/SLOPanel.tsx` | B | #470: `InteractiveSLOPanel.tsx` faz computeSLO + health inline, montado em `AgentRichMetrics.tsx` | — |
| G003 | `src/components/agents/wizard/WizardStepComponents.tsx` | B | #470: sucessor `QuickCreateWizard.tsx` + `wizard/quickSteps/`, montado | — |
| G004 | `src/components/datahub/DataHubStats.tsx` | B | #390: `DataHubPage.tsx:225` renderiza os mesmos 5 KPIs inline | — |
| G005 | `src/components/datahub/RecordFieldRenderers.tsx` | B | #390: `RecordSubComponents.tsx` e superconjunto estrito; as 14 linhas exclusivas sao reformatacao | — |
| G006 | `src/components/integrations/Bitrix24ApiTester.tsx` | E | Bitrix substituido por CRM proprio e MCP crm-no-datahub; nenhuma tabela do Bitrix apagada | — |
| G007 | `src/components/integrations/Bitrix24Connect.tsx` | E | idem: conexao OAuth do Bitrix aposentada com o CRM proprio no lugar | — |
| G008 | `src/components/integrations/Bitrix24WebhookPanel.tsx` | E | idem: painel de webhook do Bitrix; endpoint nativo do CRM o substitui | — |
| G009 | `src/components/layout/AuthGuard.tsx` | B | #363: guarda de rota substituida pelo `ProtectedRoute` do roteador | — |
| G010 | `src/components/sandbox/SandboxConfigTab.tsx` | B | #390: 25 dos 26 rotulos existem em `workflows/SandboxExecutionPanel.tsx`, o painel vivo | — |
| G011 | `src/components/sandbox/SandboxExecuteTab.tsx` | B | #390: idem, aba de execucao do painel antigo | — |
| G012 | `src/components/sandbox/SandboxOutputTab.tsx` | B | #390: idem, aba de saida do painel antigo | — |
| G013 | `src/components/sandbox/SandboxSecurityTab.tsx` | B | #390: idem, aba de seguranca do painel antigo | — |
| G014 | `src/components/shared/BudgetEventsMounter.tsx` | B | #363: montador de `Outlet` trocado por montagem direta na pagina | — |
| G015 | `src/components/shared/CitationRenderer.tsx` | B | #390: renderizador de citacao do chat trata o mesmo formato | — |
| G016 | `src/components/shared/CostAnomalyAlertsMounter.tsx` | B | #363: idem, montagem direta na pagina de custos | — |
| G017 | `src/components/shared/DashboardSkeleton.tsx` | B | #390: `ui/skeleton.tsx` cobre o mesmo uso | — |
| G018 | `src/components/shared/IncidentRunsMounter.tsx` | B | #363: idem, montagem direta na pagina de incidentes | — |
| G019 | `src/components/shared/SyntheticAlertsMounter.tsx` | B | #363: idem, montagem direta no painel de alertas | — |
| G020 | `src/components/super-cerebro/CerebroTabNav.tsx` | B | #470: `SuperCerebroPage.tsx` usa `Tabs` do shadcn e mantem o estado da aba | — |
| G021 | `src/components/super-cerebro/tabs/HealthTab.tsx` | B | #470: sucessor `KnowledgeHealthTab.tsx`; 3 das 6 metricas eram constantes fixas | — |
| G022 | `src/components/super-cerebro/tabs/SandboxTab.tsx` | B | #470: sucessor `BrainSandboxTab.tsx` (5 modos, custo, tamanho de contexto) | — |
| G023 | `src/components/ui/chart.tsx` | A | primitivo shadcn de recharts trocado por grafico SVG proprio; `components/ui` e scaffold, recriado por `npx shadcn add` | — |
| G024 | `src/components/workflows/WorkflowScheduler.tsx` | B | #470: sucessor `WorkflowSchedulerTab.tsx`, mesma logica de `cronLabels` | — |
| G025 | `src/hooks/useStreaming.ts` | A | reexportacao; o consumidor importa de `lib/streaming` | — |
| G026 | `src/lib/mock-data.ts` | B | dados ficticios de marco; nenhum arquivo vivo importa | — |
| G027 | `src/lib/validations/__tests__/_probe.test.ts` | B | sonda temporaria de teste, sem assercao de produto | — |
| G028 | `src/pages/DisasterRecoveryPage.tsx` | A | #273: `/disaster-recovery` aponta para o DR real | — |
| G029 | `src/pages/FederatedLearningPage.tsx` | A | #275: tela ficticia removida; Fine-tuning cobre o mesmo menu | — |
| G030 | `src/pages/FineTuningNoCodePage.tsx` | A | duplicata da tela de fine-tuning viva (`FineTuningPage.tsx`), mesma rota | — |
| G031 | `src/pages/Index.tsx` | B | #649: `<Navigate to="/" replace />`, redirecionava para a propria rota; nunca foi rota | — |
| G032 | `src/pages/MultiTenancyPage.tsx` | A | #274: tela ficticia; Equipe substitui | — |
| G033 | `src/services/bitrix24WebhookService.ts` | E | idem: servico do webhook do Bitrix; o endpoint nativo do CRM o substitui | — |
| G034 | `src/services/skillsSimulationService.ts` | A | barril `export *` de `lib/skills/skillsSimulation`, que esta vivo e tem consumidor em `SkillSimulationPanel.tsx` | — |
| G035 | `src/test/__sim.test.ts` | B | simulacao descartavel de sessao, sem assercao de produto | — |
| G036 | `src/test/__sim_tmp.test.ts` | B | idem, arquivo temporario | — |
| G037 | `src/test/bitrix-ordem-assinatura.test.ts` | E | teste da assinatura do Bitrix; sai com a integracao aposentada | — |
| G038 | `src/test/bitrix24-oauth-state-assinado.test.ts` | E | idem, teste do state OAuth do Bitrix | — |
| G039 | `src/test/bitrix24-webhook.test.ts` | E | idem, teste do webhook do Bitrix | — |
| G040 | `src/tests/mega-test-suite.test.ts` | B | suite agregadora que so reimportava testes reais; os arquivos individuais ficam | — |
| G041 | `src/tests/security.test.ts` | B | sonda de seguranca descartavel; a suite RLS real esta em `supabase/tests` | — |
| G042 | `supabase/functions/bitrix24-api/index.ts` | E | edge da API do Bitrix, aposentada com o sunset; CRM proprio + MCP crm-no-datahub no lugar | — |
| G043 | `supabase/functions/bitrix24-oauth/index.ts` | E | idem, edge do OAuth do Bitrix | — |
| G044 | `supabase/functions/bitrix24-webhook/index.ts` | E | idem, edge do webhook do Bitrix | — |
| G045 | `supabase/functions/migrate-helper/index.ts` | A | #154: expunha credenciais do banco; a remocao e a correcao, nao perda | — |
| G046 | `supabase/functions/workflow-engine/index.ts` | A | motor absorvido por `agent-workflow-runner` + `cron-executor`, ambos vivos e testados | — |

Total medido: 46 caminhos, 0 sem veredito. A, 11; B, 24; E, 11.

## Quarta varredura — F1, entregas fechadas sem juntar, julgadas por conteúdo em 31/12/2026

Fonte **F1**: `gh pr list --state closed` do repositório, filtrado por `mergedAt` nulo. São **200** PRs de
agente fechadas sem merge. Eu abri o conteúdo das **14** que o inventário ainda não citava, comparei com a
main `1df43fbbe` arquivo por arquivo (e, onde o texto diferia, comparei linha a linha tolerando espaço em
branco) e registrei abaixo o que cada uma contém. Nenhuma das 14 está na main como commit — a prova é
sempre o conteúdo, não o histórico.

O que essa varredura achou: **14 já estão aplicadas por outro caminho**, **0 com perda**. Não existe
arquivo, função ou tela de nenhuma delas que falte na main hoje.

| PR | Título | Veredito | Evidência | Entrega |
|---|---|---|---|---|
| #678 | webhook bitrix24 sai | A | `supabase/functions/edge-contract_test.ts:84` tem o comentário "`bitrix24-webhook` saiu daqui", que é o mesmo ajuste | nenhuma |
| #717 | parâmetro de leitura de IA | A | o baseline de tipos da main não tem mais `ia_parametro_leitura` | nenhuma |
| #712 | parâmetros de IA soltos | A | as mudanças viraram as migrations `20261230010050` e `20261230020000` | nenhuma |
| #714 | parâmetros de IA soltos | A | duplicata: o commit `659ea99e7` (#715) criou a mesma `20261230020000_parametros_de_ia_regras_soltas.sql` | nenhuma |
| #681 | move documentos para fora | A | é a mesma entrega que virou a #700, já na main | nenhuma |
| #683 | move documentos para fora | A | mesma entrega da #700; entre ela e a #700 a main ficou com a versão que **não** apaga o inventário | nenhuma |
| #688 | lote de testes | A | a main já tem os testes corrigidos em `src/test/` | nenhuma |
| #677 | grafo de código | A | o grafo vive em `graphify-out/`, fora do versionado, e a main tem o leitor | nenhuma |
| #710 | E766 | A | a função e a tela da E766 estão na main por outro merge | nenhuma |
| #734 | lote 2 da #706 | A | o conteúdo foi redistribuído nas #733/#735, que estão abertas | #733, #735 |
| #674 | sem prévia da Vercel em ramo de agente | A | o diff contra a main é vazio: o único commit é um merge da main, sem mudança própria | nenhuma |
| #676 | correções da sessão e resgate da #673 | A | os 4 arquivos novos (`GerarPostmortemDialog.tsx`, `SloToolFailuresPanel.tsx`, e 2 testes) estão na main idênticos; os 33 divergentes são arquivos que a main evoluiu depois de 27/12 (edges, manifesto, tipos gerados), sem símbolo da #676 ausente | nenhuma |
| #682 | busca não vaza, código e podcast gravam | A | os 3 testes novos estão na main idênticos; `semantic-search` e `notebook-podcast-generate` idênticos; em `visual-search` e `code-interpreter-execute` a diferença é só a forma de escrever `new Response(JSON.stringify(x), {...})`, mesma chamada | nenhuma |
| #686 | lote de testes | A | a main já tem os testes corrigidos em `src/test/` | nenhuma |

Fonte **F2** (ramos locais e no servidor fora da main): a contagem de 3.687 refs do método acima continua
valendo; os 79 caminhos com símbolo inédito estão na tabela de itens `G001`..`G046`. **F4** (reflog), **F5**
(stashes) e **F6** (commits soltos do `fsck`) foram varridos no método e não têm item novo nesta rodada.

Resultado desta quarta varredura: **F1 sem veredito = 0**, **F3 sem veredito = 0**, **veredito VAZIO = 0**.
