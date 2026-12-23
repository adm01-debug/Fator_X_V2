# CONTEXTO PARA AGENTES DE IA — ÍNDICE ÚNICO

> Gerado automaticamente por indice.py · 2026-12-23 19:52 UTC · HEAD `73cd3dd8f3` · Não edite à mão.

Um sistema, três fontes de verdade, três produtores independentes. **Leia este arquivo e vá direto à fonte certa.** Cada fato tem um dono: se duas fontes discordarem, vale o dono.

## Onde está cada coisa

| Preciso de… | Fonte (dona do fato) | Onde ler | Estado |
|---|---|---|---|
| Regras que não podem ser quebradas: RLS por operação, estados e transições, validações, fórmulas, prazos, erros de negócio, testes como especificação, inconsistências código×schema (NÃO VERIFICADO) e regras humanas (`manual/`) | **regras de negócio** | `docs/contexto/regras/07-REGRAS-DE-NEGOCIO.md` | ok · 86 min atrás |
| Tabelas, colunas, RLS/políticas, funções, triggers, cron, storage, lints — **como está em produção agora** | **banco real** | `docs/contexto/supabase/README.md` | parcial · 103 min atrás · ⚠️ 2 erro(s) de coleta no manifest (erros); 2 seção(ões) com erro em errors.md; desatualizado há 1h43 |
| Rotas, telas, módulos, hooks, edge functions, grafo de dependências, testes, scripts, convenções | **código** | `docs/contexto/codigo/INDEX.md` | ok · 84 min atrás |

## Ordem de leitura antes de qualquer tarefa ou planejamento

1. **regras de negócio** — Qualquer mudança de comportamento · Antes de criar status/valor/validação · Antes de planejar.
2. **banco real** — Vou tocar tabela/coluna/política/função SQL · Quero saber se algo existe de verdade no banco.
3. **código** — Vou mexer em tela/rota/hook/edge · Preciso saber onde uma coisa vive e quem a usa.

## Regras do protocolo

- Tabela/coluna/política existe? → **banco real**. Migrations do repo são histórico, não estado.
- Onde fica, quem chama, o que importa o quê? → **código**.
- Pode fazer isso? Qual estado vem depois? Qual o limite? → **regras de negócio** (inclui `manual/`, escrito por humanos, prioridade máxima).
- Item listado como **NÃO VERIFICADO** ou **inconsistência** em qualquer fonte: confirme na fonte dona antes de assumir.
- Nada aqui é editado à mão. Para registrar uma regra que só o negócio sabe, escreva em `manual/` da fonte de regras.

<details><summary>Arquivos de <b>banco real</b> (`docs/contexto/supabase/`)</summary>

- `docs/contexto/supabase/CHANGELOG.md`
- `docs/contexto/supabase/README.md`
- `docs/contexto/supabase/auth.md`
- `docs/contexto/supabase/cron-runs.md`
- `docs/contexto/supabase/cron.md`
- `docs/contexto/supabase/edge-functions.md`
- `docs/contexto/supabase/errors.md`
- `docs/contexto/supabase/extensions.md`
- `docs/contexto/supabase/foreign-servers.md`
- `docs/contexto/supabase/functions.md`
- `docs/contexto/supabase/grants.md`
- `docs/contexto/supabase/indexes.md`
- `docs/contexto/supabase/lints.md`
- `docs/contexto/supabase/manifest.json`
- `docs/contexto/supabase/migrations.md`
- `docs/contexto/supabase/policies.md`
- `docs/contexto/supabase/project-config.md`
- `docs/contexto/supabase/queues.md`
- `docs/contexto/supabase/realtime.md`
- `docs/contexto/supabase/relationships.md`
- `docs/contexto/supabase/roles.md`
- `docs/contexto/supabase/schemas.md`
- `docs/contexto/supabase/sequences.md`
- `docs/contexto/supabase/snapshot.json`
- `docs/contexto/supabase/stats.json`
- `docs/contexto/supabase/stats.md`
- `docs/contexto/supabase/storage.md`
- `docs/contexto/supabase/tables.md`
- `docs/contexto/supabase/tables/_supabase_internal_triggers.md`
- `docs/contexto/supabase/tables/arquivo/bitrix.md`
- `docs/contexto/supabase/tables/arquivo/bitrix24_webhook_events.md`
- `docs/contexto/supabase/tables/internal/cron_tokens.md`
- `docs/contexto/supabase/tables/internal/db_health_samples.md`
- `docs/contexto/supabase/tables/internal/detector_slo_state.md`
- `docs/contexto/supabase/tables/internal/index_usage_snapshots.md`
- `docs/contexto/supabase/tables/internal/partitioned_families.md`
- `docs/contexto/supabase/tables/internal/query_perf_baseline.md`
- `docs/contexto/supabase/tables/internal/query_perf_snapshots.md`
- `docs/contexto/supabase/tables/internal/query_stats_snapshots.md`
- `docs/contexto/supabase/tables/internal/rollback_snapshots.md`
- `docs/contexto/supabase/tables/internal/table_activity_snapshots.md`
- `docs/contexto/supabase/tables/internal/wal_snapshots.md`
- `docs/contexto/supabase/tables/public/access_blocked_log.md`
- `docs/contexto/supabase/tables/public/account_lockouts.md`
- `docs/contexto/supabase/tables/public/agent_configs.md`
- `docs/contexto/supabase/tables/public/agent_eval_datasets.md`
- `docs/contexto/supabase/tables/public/agent_eval_results.md`
- `docs/contexto/supabase/tables/public/agent_eval_runs.md`
- `docs/contexto/supabase/tables/public/agent_experiment_runs.md`
- `docs/contexto/supabase/tables/public/agent_experiments.md`
- `docs/contexto/supabase/tables/public/agent_graphs.md`
- `docs/contexto/supabase/tables/public/agent_installed_skills.md`
- `docs/contexto/supabase/tables/public/agent_memories.md`
- `docs/contexto/supabase/tables/public/agent_memories_v2.md`
- `docs/contexto/supabase/tables/public/agent_permissions.md`
- `docs/contexto/supabase/tables/public/agent_routing_config.md`
- `docs/contexto/supabase/tables/public/agent_sandbox_configs.md`
- `docs/contexto/supabase/tables/public/agent_skills.md`
- `docs/contexto/supabase/tables/public/agent_templates.md`
- `docs/contexto/supabase/tables/public/agent_traces.md`
- `docs/contexto/supabase/tables/public/agent_traces_v2.md`
- `docs/contexto/supabase/tables/public/agent_usage.md`
- `docs/contexto/supabase/tables/public/agent_versions.md`
- `docs/contexto/supabase/tables/public/agent_workflow_runs.md`
- `docs/contexto/supabase/tables/public/agent_workflows.md`
- `docs/contexto/supabase/tables/public/agents.md`
- `docs/contexto/supabase/tables/public/alert_rules.md`
- `docs/contexto/supabase/tables/public/alerts.md`
- `docs/contexto/supabase/tables/public/api_keys.md`
- `docs/contexto/supabase/tables/public/asset_audits.md`
- `docs/contexto/supabase/tables/public/assets.md`
- `docs/contexto/supabase/tables/public/audit_events.md`
- `docs/contexto/supabase/tables/public/audit_log.md`
- `docs/contexto/supabase/tables/public/audit_log_old.md`
- `docs/contexto/supabase/tables/public/audit_log_v2.md`
- `docs/contexto/supabase/tables/public/audit_log_v2_2026_09.md`
- `docs/contexto/supabase/tables/public/audit_log_v2_2026_10.md`
- `docs/contexto/supabase/tables/public/audit_log_v2_2026_11.md`
- `docs/contexto/supabase/tables/public/audit_log_v2_2026_12.md`
- `docs/contexto/supabase/tables/public/audit_log_v2_2027_01.md`
- … +244

</details>

<details><summary>Arquivos de <b>código</b> (`docs/contexto/codigo/`)</summary>

- `docs/contexto/codigo/GRAPH_REPORT.md`
- `docs/contexto/codigo/INDEX.md`
- `docs/contexto/codigo/banco.json`
- `docs/contexto/codigo/baseline.json`
- `docs/contexto/codigo/componentes.json`
- `docs/contexto/codigo/convencoes.json`
- `docs/contexto/codigo/edge-functions.json`
- `docs/contexto/codigo/ferramentas.json`
- `docs/contexto/codigo/grafo-arestas.json`
- `docs/contexto/codigo/grafo-graphify.json`
- `docs/contexto/codigo/grafo.json`
- `docs/contexto/codigo/hooks.json`
- `docs/contexto/codigo/logica.json`
- `docs/contexto/codigo/manifest.json`
- `docs/contexto/codigo/modulos.json`
- `docs/contexto/codigo/rotas.json`
- `docs/contexto/codigo/scripts.json`
- `docs/contexto/codigo/testes.json`

</details>

<details><summary>Arquivos de <b>regras de negócio</b> (`docs/contexto/regras/`)</summary>

- `docs/contexto/regras/07-REGRAS-DE-NEGOCIO.md`
- `docs/contexto/regras/10-ACESSO-E-SEGURANCA.md`
- `docs/contexto/regras/11-GLOSSARIO-E-LACUNAS.md`
- `docs/contexto/regras/context.json`
- `docs/contexto/regras/manifest.json`
- `docs/contexto/regras/manual/README.md`
- `docs/contexto/regras/manual/TEMPLATE-regras-de-negocio.md`

</details>
