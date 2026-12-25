# Cron — execuções recentes

Últimas 3 por job (7 dias). Definições em `cron.md`.


## 1 · rate-limit-cleanup-hourly

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 18:05:00 | succeeded | 0.02 | 1 row |
| 2026-12-25 17:05:00 | succeeded | 0.01 | 1 row |
| 2026-12-25 16:05:00 | succeeded | 0.02 | 1 row |


## 2 · auth-attempts-cleanup-daily

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 03:15:00 | failed | 0.00 | ERROR:  function public.cleanup_old_auth_attempts() does not exist LINE 1: SELECT public.cleanup_old_auth_attempts()                ^ HINT:  No function matches the given name and argument types. You might need to add explicit type casts.  |
| 2026-12-24 03:15:00 | failed | 0.01 | ERROR:  function public.cleanup_old_auth_attempts() does not exist LINE 1: SELECT public.cleanup_old_auth_attempts()                ^ HINT:  No function matches the given name and argument types. You might need to add explicit type casts.  |
| 2026-12-23 03:15:00 | failed | 0.01 | ERROR:  function public.cleanup_old_auth_attempts() does not exist LINE 1: SELECT public.cleanup_old_auth_attempts()                ^ HINT:  No function matches the given name and argument types. You might need to add explicit type casts.  |


## 19 · slack-ephemeral-cleanup

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 04:00:00 | succeeded | 0.01 | 1 row |
| 2026-12-24 04:00:00 | succeeded | 0.01 | 1 row |
| 2026-12-23 04:00:00 | succeeded | 0.02 | 1 row |


## 31 · purge-crm-cadence-runs-daily

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 04:17:00 | succeeded | 0.01 | 1 row |
| 2026-12-24 04:17:00 | succeeded | 0.01 | 1 row |
| 2026-12-23 04:17:00 | succeeded | 0.01 | 1 row |


## 145 · drop-old-partitions

_nenhum_


## 146 · capture-perf-snapshot

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 03:30:00 | succeeded | 0.26 | 3 rows |
| 2026-12-24 03:30:00 | succeeded | 0.27 | 3 rows |
| 2026-12-23 03:30:00 | succeeded | 0.27 | 3 rows |


## 147 · check-db-bloat

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 03:45:00 | succeeded | 0.80 | 1 row |
| 2026-12-24 03:45:00 | succeeded | 1.05 | 1 row |
| 2026-12-23 03:45:00 | succeeded | 0.97 | 1 row |


## 148 · prune-perf-snapshots

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-20 04:00:00 | succeeded | 0.04 | 1 row |


## 149 · capture-perf-snapshot-daily

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 03:15:00 | succeeded | 0.74 | 3 rows |
| 2026-12-24 03:15:00 | succeeded | 0.71 | 3 rows |
| 2026-12-23 03:15:00 | succeeded | 0.52 | 3 rows |


## 150 · sample-rollback-stats

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 18:17:00 | succeeded | 0.02 | 1 row |
| 2026-12-25 18:16:00 | succeeded | 0.01 | 1 row |
| 2026-12-25 18:15:00 | succeeded | 0.03 | 1 row |


## 151 · sample-wal-stats

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 18:17:00 | succeeded | 0.01 | 1 row |
| 2026-12-25 18:16:00 | succeeded | 0.01 | 1 row |
| 2026-12-25 18:15:00 | succeeded | 0.01 | 1 row |


## 152 · prune-wal-snapshots

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 03:17:00 | succeeded | 0.01 | 1 row |
| 2026-12-24 03:17:00 | succeeded | 0.01 | 1 row |
| 2026-12-23 03:17:00 | succeeded | 0.00 | 1 row |


## 153 · cleanup-orphan-sessions

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 18:10:00 | succeeded | 0.02 | 4 rows |
| 2026-12-25 18:00:00 | succeeded | 0.02 | 4 rows |
| 2026-12-25 17:50:00 | succeeded | 0.02 | 4 rows |


## 155 · slack-cleanup-dedupe

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 18:15:00 | succeeded | 0.01 | 1 row |
| 2026-12-25 18:00:00 | succeeded | 0.00 | 1 row |
| 2026-12-25 17:45:00 | succeeded | 0.02 | 1 row |


## 156 · capture-db-health-every-5min

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 18:15:00 | succeeded | 0.04 | 1 row |
| 2026-12-25 18:10:00 | succeeded | 0.03 | 1 row |
| 2026-12-25 18:05:00 | succeeded | 0.04 | 1 row |


## 157 · prune-db-health-samples-daily

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 03:20:00 | succeeded | 0.02 | 1 row |
| 2026-12-24 03:20:00 | succeeded | 0.02 | 1 row |
| 2026-12-23 03:20:00 | succeeded | 0.02 | 1 row |


## 158 · detect-health-trend-every-15min

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 18:15:00 | succeeded | 0.02 | 1 row |
| 2026-12-25 18:00:00 | succeeded | 0.02 | 1 row |
| 2026-12-25 17:45:00 | succeeded | 0.01 | 1 row |


## 159 · smoke-test-health-alerts-every-6h

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 18:07:00 | succeeded | 0.23 | 1 row |
| 2026-12-25 12:07:00 | succeeded | 0.03 | 1 row |
| 2026-12-25 06:07:00 | succeeded | 0.03 | 1 row |


## 160 · smoke-test-wal-every-6h

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 18:13:00 | succeeded | 0.02 | 1 row |
| 2026-12-25 12:13:00 | succeeded | 0.02 | 1 row |
| 2026-12-25 06:13:00 | succeeded | 0.02 | 1 row |


## 161 · smoke-test-conn-every-6h

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 12:19:00 | succeeded | 0.02 | 1 row |
| 2026-12-25 06:19:00 | succeeded | 0.02 | 1 row |
| 2026-12-25 00:19:00 | succeeded | 0.02 | 1 row |


## 162 · detect-slo-breach-every-15min

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 18:03:00 | succeeded | 0.25 | 1 row |
| 2026-12-25 17:48:00 | succeeded | 0.25 | 1 row |
| 2026-12-25 17:33:00 | succeeded | 0.28 | 1 row |


## 163 · ensure-monthly-partitions

_nenhum_


## 164 · prune-traces-retention-daily

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 03:10:00 | succeeded | 0.03 | 1 row |
| 2026-12-24 03:10:00 | succeeded | 0.03 | 1 row |
| 2026-12-23 03:10:00 | succeeded | 0.04 | 1 row |


## 165 · retention-job-health-watchdog

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 12:40:00 | succeeded | 0.01 | 1 row |
| 2026-12-25 11:40:00 | succeeded | 0.01 | 1 row |
| 2026-12-25 10:40:00 | succeeded | 0.01 | 1 row |


## 166 · refresh-knowledge-graph-health-daily

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 03:20:00 | succeeded | 0.10 | 1 row |
| 2026-12-24 03:20:00 | succeeded | 0.07 | 1 row |
| 2026-12-23 03:20:00 | succeeded | 0.08 | 1 row |


## 168 · slack-dlq-retry

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 18:15:00 | succeeded | 0.02 | 1 row |
| 2026-12-25 18:10:00 | succeeded | 0.01 | 1 row |
| 2026-12-25 18:05:00 | succeeded | 0.01 | 1 row |


## 169 · cron-executor-tick

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 18:17:00 | succeeded | 0.01 | 1 row |
| 2026-12-25 18:16:00 | succeeded | 0.01 | 1 row |
| 2026-12-25 18:15:00 | succeeded | 0.02 | 1 row |


## 170 · rag-embed-backfill

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 18:15:00 | succeeded | 0.01 | 1 row |
| 2026-12-25 18:00:00 | succeeded | 0.01 | 1 row |
| 2026-12-25 17:45:00 | succeeded | 0.04 | 1 row |


## 171 · purge-telemetry-daily

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 03:20:00 | succeeded | 0.03 | 5 rows |
| 2026-12-24 03:20:00 | succeeded | 0.04 | 5 rows |
| 2026-12-23 03:20:00 | succeeded | 0.05 | 5 rows |


## 177 · purge-edge-invocations-daily

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 03:35:00 | succeeded | 0.10 | 1 row |
| 2026-12-24 03:35:00 | succeeded | 0.11 | 1 row |


## 178 · ia-creditos-renovacao-mensal

_nenhum_


## 179 · ia-creditos-eventos

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2026-12-25 18:15:00 | failed | 0.01 | ERROR:  column "id" does not exist LINE 1: SELECT id, evento_id, tipo, payload FROM public.evento_inbox...                ^ HINT:  Perhaps you meant to reference the column "evento_inbox.ids". QUERY:  SELECT id, evento_id, tipo, payload FROM public.evento_inbox WHERE processado_em IS NULL ORDER BY r |
| 2026-12-25 18:10:00 | failed | 0.01 | ERROR:  column "id" does not exist LINE 1: SELECT id, evento_id, tipo, payload FROM public.evento_inbox...                ^ HINT:  Perhaps you meant to reference the column "evento_inbox.ids". QUERY:  SELECT id, evento_id, tipo, payload FROM public.evento_inbox WHERE processado_em IS NULL ORDER BY r |
| 2026-12-25 18:05:00 | failed | 0.01 | ERROR:  column "id" does not exist LINE 1: SELECT id, evento_id, tipo, payload FROM public.evento_inbox...                ^ HINT:  Perhaps you meant to reference the column "evento_inbox.ids". QUERY:  SELECT id, evento_id, tipo, payload FROM public.evento_inbox WHERE processado_em IS NULL ORDER BY r |
