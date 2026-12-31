# Auditoria dos 199 heads arquivados — o que existe fora da `main`

`refs/remotes/origin-arquivo/**/pull/*/head` guarda o snapshot de cada PR antiga do
repositório original. Este documento responde uma pergunta só: **sobrou trabalho ali que
não está na `main`?**

## Método (por que os critérios óbvios não servem)

Os refs arquivados têm **raiz de commit diferente** da `main`. `git merge-base`, `git cherry`
e comparação de SHA dão resultado absurdo neles. O único critério honesto é **comparar
caminho e conteúdo**.

1. Liste os 199 heads (`git for-each-ref refs/remotes/origin-arquivo`).
2. Para cada head, liste `supabase/`, `src/` e `scripts/`.
3. Marque todo caminho **ausente** da árvore de `origin/main`.
4. Compare o **conteúdo** dos que sobraram com o da `main` antes de chamar de perdido —
   renomear arquivo não é perder trabalho.

Resultado: **27 caminhos** sem contrapartida, todos vindos de **uma única PR** (#276), porque
cada PR nova copiava o estado da anterior. Zero arquivos exclusivos de PRs diferentes.

## Veredito dos 27

| Caminho                                                            | Situação                 | Por quê                                                                                                                                                                       |
| ------------------------------------------------------------------ | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/pages/DisasterRecoveryPage.tsx`                               | **já coberto**           | Rota `/disaster-recovery` redireciona para `/observability/dr-drills` (`drDrillService` real). A página antiga era tabela fixa de backups com `toast` de mentira.             |
| `src/pages/FederatedLearningPage.tsx`                              | **já coberto**           | `/federated-learning` redireciona para `/fine-tuning`. A página antiga tinha 4 nós fixos.                                                                                     |
| `src/pages/MultiTenancyPage.tsx`                                   | **já coberto**           | `/multi-tenancy` redireciona para `/team`. A página antiga tinha 3 tenants fixos.                                                                                             |
| `src/pages/AutomationsPage.tsx`                                    | **já coberto**           | `/automations` redireciona para `/automation`.                                                                                                                                |
| `src/components/layout/AuthGuard.tsx`                              | **já coberto**           | `ProtectedRoute` + `AuthContext` fazem o mesmo, com RBAC.                                                                                                                     |
| `src/components/agents/AgentCardGrid.tsx`                          | **já coberto**           | `agents/AgentCard.tsx` + `AgentCardViewer.tsx`.                                                                                                                               |
| `src/components/agents/wizard/WizardStepComponents.tsx`            | **já coberto**           | Wizard refeito em `agents/wizard/`.                                                                                                                                           |
| `src/components/datahub/DataHubStats.tsx`                          | **já coberto**           | `DataHubExplorerTab` + `DataHubHealthTab`.                                                                                                                                    |
| `src/components/datahub/RecordFieldRenderers.tsx`                  | **já coberto**           | Renderização vive em `RecordDetail.tsx` + `RecordSubComponents.tsx`.                                                                                                          |
| `src/components/sandbox/Sandbox*Tab.tsx` (4)                       | **já coberto**           | `agents/detail/AgentSandboxTab.tsx` e `super-cerebro/BrainSandboxTab.tsx`.                                                                                                    |
| `src/components/shared/DashboardSkeleton.tsx`                      | **já coberto**           | `shared/PageSkeleton.tsx` e `SkeletonLoader.tsx`.                                                                                                                             |
| `src/components/shared/CitationRenderer.tsx`                       | **já coberto**           | `super-cerebro/CitedMarkdown.tsx` + `CitationDialog.tsx`.                                                                                                                     |
| `src/components/super-cerebro/CerebroTabNav.tsx`                   | **já coberto**           | Navegação por `Tabs` em `SuperCerebroPage`.                                                                                                                                   |
| `src/components/super-cerebro/tabs/HealthTab.tsx`                  | **já coberto**           | `super-cerebro/KnowledgeHealthTab.tsx`, montado na aba `health`.                                                                                                              |
| `src/components/super-cerebro/tabs/SandboxTab.tsx`                 | **já coberto**           | `super-cerebro/BrainSandboxTab.tsx`.                                                                                                                                          |
| `src/components/workflows/WorkflowScheduler.tsx`                   | **já coberto**           | `workflows/WorkflowSchedulerTab.tsx`, usado em `WorkflowsPage`.                                                                                                               |
| `shared/BudgetEventsMounter.tsx`                                   | **absorvido**            | `shared/RealtimeAlertsMounter.tsx` cobre `budget_events`, `cost_alerts`, `synthetic_results` e `incident_runs` **num canal só**.                                              |
| `shared/CostAnomalyAlertsMounter.tsx`                              | **absorvido**            | idem acima.                                                                                                                                                                   |
| `shared/SyntheticAlertsMounter.tsx`                                | **absorvido**            | idem acima.                                                                                                                                                                   |
| `shared/IncidentRunsMounter.tsx`                                   | **absorvido**            | idem acima.                                                                                                                                                                   |
| `supabase/functions/migrate-helper/index.ts`                       | **obsoleta por desenho** | Cabeçalho: _"Após a migração, remova esta função."_ Guarda chave fixa (`x-access-key`) no código — pôr isso de volta seria criar uma porta de entrada com segredo versionado. |
| `supabase/migrations/20260332000001_fix_stub_schemas.sql`          | **idêntica**             | Já no repo como `20260401000003_fix_stub_schemas.sql` (SQL normalizado, byte-equivalente).                                                                                    |
| `supabase/migrations/20260332000002_consolidated_schema_fixes.sql` | **idêntica**             | Já no repo como `20260401000004_consolidated_schema_fixes.sql`.                                                                                                               |

## O que essa varredura **achou** (e virou correção)

`src/components/agents/detail/SLOPanel.tsx` calculava a barra de progresso assim:

```ts
const ratio = t.inverted
  ? Math.min(100, (t.target / Math.max(t.value, 0.001)) * 100) // errado
  : Math.min(100, (t.value / t.target) * 100); // certo
```

Para alvo invertido (latência, erro — "menor é melhor"), com valor **0** a barra ia a
**100%**: o painel pintava cheio justamente no melhor caso, e dava 100% em _qualquer_ valor
abaixo do alvo. O `InteractiveSLOPanel` atual não desenha mais barra por alvo (só o burn do
error budget), então o defeito **não existe mais** — e junto com ele sumiu a leitura visual
de "quão longe do alvo está cada SLO".

## Conclusão

Nenhum trabalho exclusivo foi perdido nos 199 heads. Os 27 caminhos sem contrapartida são
substituídos por equivalentes melhores ou são artefatos obsoletos por desenho. A única
regressão de verdade é de **apresentação**: a barra de progresso por alvo SLO não existe
mais em lugar nenhum.

## Como repetir

```bash
# 1. lista os heads
git for-each-ref --format='%(refname)' refs/remotes/origin-arquivo | grep '/pull/' > /tmp/heads.txt
# 2. caminhos ausentes na main
git -C ~/projetos/Fator_X_V2 ls-tree -r --name-only origin/main | sort > /tmp/main.txt
# 3. para cada head: diff de caminhos; depois compare conteúdo dos remanescentes
```

---

# Branches `resgate/20261223/*` — auditoria

Segunda leva: as 36 branches criadas pelo resgate automático de 23/12, depois que os
199 heads arquivados foram triados acima. Critério idêntico (caminho ausente + comparação
de conteúdo + comparação de símbolos exportados), mais o teste de tag obsoleta.

## Absorvidas por prova de conteúdo

| Branch                                                              | Arquivos | Prova                                                                                                                                                               |
| ------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lote-orfao-untracked-17f6cff`                                      | 85       | `git diff --diff-filter=A 73cd3dd8f3 $B` = 94 arquivos, **0 ausentes** nesta branch; 47 idênticos, 47 evoluídos. Comparador de símbolos exportados: **0 perdidos**. |
| `master-5d4896d`                                                    | 1545     | Commit de 04/08 ("Migração Banco Lovable para Supabase"), 25 arquivos únicos, mesma família órfã já triada acima.                                                   |
| `fixmig-refs-heads-claude-feat-prompts-templates-0301-0100-8b8136c` | 1        | Migration `20261224000000_enriquece_prompts_dos_templates.sql` — **resgatada** (ver abaixo).                                                                        |
| `fixmig-stash-1--894eb47`                                           | 1        | Idêntica à anterior (md5 igual entre as duas).                                                                                                                      |
| `fixmig-refs-heads-copilot-chore-conta-crm-261231-6b7c579`          | 20       | 2 arquivos com trabalho exclusivo — **resgatados** (ver abaixo); 18 são remoção Bitrix já feita na `main`.                                                          |
| `fixmig-refs-heads-copilot-chore-diag-arquitetura-261231-381d297`   | 2        | `diag-tmp.yml` + `scripts/diag.mjs` — descartáveis por desenho; o dado que produziram está registrado abaixo.                                                       |
| demais (~29)                                                        | —        | Ponteiros para a linhagem `main`; nada exclusivo.                                                                                                                   |

## Trabalho exclusivo resgatado

**1. `20261224000000_enriquece_prompts_dos_templates.sql`** (agente
`claude/feat-prompts-templates-0301-0100`, commit `b6e56116f8`, parado desde 24/12).
531 linhas, 32 `UPDATE ... WHERE is_public AND name = '...'` com `jsonb_set` só na chave
`system_prompt`, idempotente. Validada em Postgres 16 descartável: aplicou sem erro,
resultado `0 curtos | 32 ricos | 32 total`, campo `model` preservado nos 32, reaplicação
idempotente e `COMMENT ON TABLE` gravado.

**2. Botão "Migrar dados" do Bitrix24** (branch `copilot/chore-conta-crm-261231`).
O agente tinha escrito em `crmService` que `syncFromBitrix24` existia **sem nenhum
chamador**: a edge `crm-bitrix-sync` só era exercitada por `crm-service.test.ts`. Sem essa
tela, aposentar o Bitrix perderia o histórico de deals, contatos e empresas do CRM.
Resgatado com o `syncFromBitrix24Probe` (status do vínculo pela própria `crm-bitrix-sync`
com `entities: []`, sem edge nova).

## Dado de produção medido (run `conta-crm-tmp`, 23/12)

| Consulta                                                                                                          | Resultado                                             |
| ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `bitrix24_webhook_events`                                                                                         | **não existe** em produção (a tabela já foi removida) |
| Procedures com `bitrix` no nome                                                                                   | **0**                                                 |
| `crm_deals` / `crm_contacts` / `crm_companies` / `crm_activities` / `crm_pipelines` / `crm_stages` / `crm_events` | **0** linhas em todas                                 |
| `agent_routing_config`                                                                                            | tabela existe, **0 linhas**                           |
| `workspaces` / `agents`                                                                                           | 12 / 1                                                |

Consequência para o sunset: a migration `20261222120000_sunset_bitrix_tabelas` só precisa
remover `bitrix` e ajustar o `CHECK` de `agent_routing_config.source` — as tabelas do CRM
nativo estão vazias, então migrar não tem nada a mover **hoje**, e o botão "Migrar dados"
passa a ser a garantia de que, quando houver dado no Bitrix, ele chega ao CRM nativo.

## Stash `3f9b59965` — 7 migrations que a `main` não tinha

Varrendo `git stash list` além das branches, achei `3f9b59965` (`WIP on
claude/merge-fold-582-2212-2400`) com **476 linhas de SQL em 7 migrations que nunca
chegaram na `main`**. O stash é commit de merge, e o diff dele contra a branch para
`supabase/functions/slack-alert-dispatcher/` é **vazio**: a migration dizia que o
destinatário passaria a aceitar `workspace_id` nulo, mas o código nunca foi escrito.

Resgatado no commit `242faf553`, com a edge completada:

| Migration                                          | Defeito medido em produção                                                                                      |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `20261223180000_unique_para_alvos_de_upsert`       | 16 tabelas usadas em `onConflict` sem índice UNIQUE; `idempotency_keys` só tinha a PK                           |
| `20261223181000_catalogo_de_papeis_legivel`        | `NULL IN (...)` nunca é verdade → catálogo de RBAC ilegível para todos; escrita aceitava `user_id = auth.uid()` |
| `20261223181100_ia_credito_saldo_security_invoker` | única view sem `security_invoker`; saldo de tokens de todos visível a qualquer sessão                           |
| `20261223182000_dispatch_alerta_colunas_reais`     | 1.814 falhas de cron; 5.574 alertas (710 `critical`) nunca enviados                                             |
| `20261223213000_templates_sem_bitrix24`            | 4 dos 32 arquétipos ainda com a tool `bitrix24`                                                                 |
| `20261223220000_deploy_connections_sem_bitrix24`   | CHECK ainda aceitava o canal `bitrix24`                                                                         |
| `20261223230000_agendar_recompute_memory_tier`     | `recompute_memory_tier()` órfã, sem cron                                                                        |

Todas aplicadas **duas vezes** num Postgres descartável (idempotência provada) e os
efeitos conferidos linha a linha. `templates_sem_bitrix24` usa `SELECT DISTINCT`:
sem isso, um template que já tivesse `crm_action` ao lado de `bitrix24` sairia com a
tool duplicada e o runner chamaria o CRM duas vezes por turno.

Achado fora do escopo, registrado e não corrigido: das 10 tools citadas no catálogo de
32 arquétipos, só `crm_action` tem nó em `agent-workflow-runner` (linha 308).
`catalogo_produtos`, `calculadora_precos`, `gerador_pdf`, `email_send`, `nps_survey`,
`n8n`, `rastreio_transportadora`, `open_finance` e `boleto` não têm implementação
em `supabase/functions/` — um agente criado desses templates recebe ferramenta que
não existe.
