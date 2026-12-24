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
