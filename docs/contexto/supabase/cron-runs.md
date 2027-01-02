# Cron — execuções recentes

Últimas 3 por job (7 dias). Definições em `cron.md`.


## 1 · rate-limit-cleanup-hourly

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 12:05:00 | succeeded | 0.01 | 1 row |
| 2027-01-02 11:05:00 | succeeded | 0.01 | 1 row |
| 2027-01-02 10:05:00 | succeeded | 0.01 | 1 row |


## 2 · auth-attempts-cleanup-daily

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 03:15:00 | succeeded | 0.01 | 1 row |
| 2027-01-01 03:15:00 | succeeded | 0.06 | 1 row |
| 2026-12-31 03:15:00 | succeeded | 0.02 | 1 row |


## 19 · slack-ephemeral-cleanup

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 04:00:00 | succeeded | 0.01 | 1 row |
| 2027-01-01 04:00:00 | succeeded | 0.01 | 1 row |
| 2026-12-31 04:00:00 | succeeded | 0.03 | 1 row |


## 31 · purge-crm-cadence-runs-daily

_nenhum_


## 145 · drop-old-partitions

_nenhum_


## 146 · capture-perf-snapshot

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 03:30:00 | succeeded | 0.29 | 3 rows |
| 2027-01-01 03:30:00 | succeeded | 0.33 | 3 rows |
| 2026-12-31 03:30:00 | succeeded | 0.27 | 3 rows |


## 147 · check-db-bloat

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 03:45:00 | succeeded | 0.47 | 1 row |
| 2027-01-01 03:45:00 | succeeded | 1.33 | 1 row |
| 2026-12-31 03:45:00 | succeeded | 1.49 | 1 row |


## 148 · prune-perf-snapshots

_nenhum_


## 149 · capture-perf-snapshot-daily

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 03:15:00 | succeeded | 0.76 | 3 rows |
| 2027-01-01 03:15:00 | succeeded | 0.86 | 3 rows |
| 2026-12-31 03:15:00 | succeeded | 0.86 | 3 rows |


## 150 · sample-rollback-stats

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 12:15:00 | succeeded | 0.02 | 1 row |
| 2027-01-02 12:14:00 | succeeded | 0.01 | 1 row |
| 2027-01-02 12:13:00 | succeeded | 0.02 | 1 row |


## 151 · sample-wal-stats

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 12:15:00 | succeeded | 0.01 | 1 row |
| 2027-01-02 12:14:00 | succeeded | 0.01 | 1 row |
| 2027-01-02 12:13:00 | succeeded | 0.01 | 1 row |


## 152 · prune-wal-snapshots

_nenhum_


## 153 · cleanup-orphan-sessions

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 12:10:00 | succeeded | 0.02 | 4 rows |
| 2027-01-02 12:00:00 | succeeded | 0.01 | 4 rows |
| 2027-01-02 11:50:00 | succeeded | 0.02 | 4 rows |


## 155 · slack-cleanup-dedupe

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 12:15:00 | succeeded | 0.01 | 1 row |
| 2027-01-02 12:00:00 | succeeded | 0.02 | 1 row |
| 2027-01-02 11:45:00 | succeeded | 0.01 | 1 row |


## 156 · capture-db-health-every-5min

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 12:15:00 | succeeded | 0.05 | 1 row |
| 2027-01-02 12:10:00 | succeeded | 0.03 | 1 row |
| 2027-01-02 12:05:00 | succeeded | 0.04 | 1 row |


## 157 · prune-db-health-samples-daily

_nenhum_


## 158 · detect-health-trend-every-15min

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 12:15:00 | succeeded | 0.03 | 1 row |
| 2027-01-02 12:00:00 | succeeded | 0.05 | 1 row |
| 2027-01-02 11:45:00 | succeeded | 0.08 | 1 row |


## 159 · smoke-test-health-alerts-every-6h

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 12:07:00 | succeeded | 0.12 | 1 row |
| 2027-01-02 06:07:00 | succeeded | 0.07 | 1 row |
| 2027-01-02 00:07:00 | succeeded | 0.16 | 1 row |


## 160 · smoke-test-wal-every-6h

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 12:13:00 | succeeded | 0.04 | 1 row |
| 2027-01-02 06:13:00 | succeeded | 0.04 | 1 row |
| 2027-01-02 00:13:00 | succeeded | 0.04 | 1 row |


## 161 · smoke-test-conn-every-6h

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 06:19:00 | succeeded | 0.05 | 1 row |
| 2027-01-02 00:19:00 | succeeded | 0.05 | 1 row |
| 2027-01-01 18:19:00 | succeeded | 0.04 | 1 row |


## 162 · detect-slo-breach-every-15min

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 12:03:00 | succeeded | 0.33 | 1 row |
| 2027-01-02 11:48:00 | succeeded | 0.34 | 1 row |
| 2027-01-02 11:33:00 | succeeded | 0.33 | 1 row |


## 163 · ensure-monthly-partitions

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-01 03:00:00 | succeeded | 0.16 | 2 rows |


## 164 · prune-traces-retention-daily

_nenhum_


## 165 · retention-job-health-watchdog

_nenhum_


## 166 · refresh-knowledge-graph-health-daily

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 03:20:00 | succeeded | 0.08 | 1 row |
| 2027-01-01 03:20:00 | succeeded | 0.07 | 1 row |
| 2026-12-31 03:20:00 | succeeded | 0.08 | 1 row |


## 168 · slack-dlq-retry

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 12:15:00 | succeeded | 0.02 | 1 row |
| 2027-01-02 12:10:00 | succeeded | 0.03 | 1 row |
| 2027-01-02 12:05:00 | succeeded | 0.02 | 1 row |


## 169 · cron-executor-tick

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 12:15:00 | succeeded | 0.01 | 1 row |
| 2027-01-02 12:14:00 | succeeded | 0.01 | 1 row |
| 2027-01-02 12:13:00 | succeeded | 0.02 | 1 row |


## 170 · rag-embed-backfill

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 12:15:00 | succeeded | 0.01 | 1 row |
| 2027-01-02 12:00:00 | succeeded | 0.02 | 1 row |
| 2027-01-02 11:45:00 | succeeded | 0.01 | 1 row |


## 171 · purge-telemetry-daily

_nenhum_


## 177 · purge-edge-invocations-daily

_nenhum_


## 178 · ia-creditos-renovacao-mensal

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-01 04:00:00 | succeeded | 0.04 | 1 row |


## 179 · ia-creditos-eventos

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 12:15:00 | succeeded | 0.03 | 1 row |
| 2027-01-02 12:10:00 | succeeded | 0.02 | 1 row |
| 2027-01-02 12:05:00 | succeeded | 0.01 | 1 row |


## 183 · autograph_recompute_tier_daily

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 04:15:00 | succeeded | 0.02 | 1 row |
| 2027-01-01 04:15:00 | succeeded | 0.02 | 1 row |
| 2026-12-31 04:15:00 | succeeded | 0.04 | 1 row |


## 184 · eventos-despachante

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 12:15:00 | succeeded | 0.03 | 1 row |
| 2027-01-02 12:14:00 | succeeded | 0.00 | 1 row |
| 2027-01-02 12:13:00 | succeeded | 0.01 | 1 row |


## 185 · detect-slow-queries-every-15min

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 12:09:00 | succeeded | 0.05 | 1 row |
| 2027-01-02 11:54:00 | succeeded | 0.05 | 1 row |
| 2027-01-02 11:39:00 | succeeded | 0.04 | 1 row |


## 186 · reset-pg-stat-statements-weekly

_nenhum_


## 187 · refresh-secrets-status-daily

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 05:25:00 | succeeded | 0.01 | 1 row |


## 188 · test-partition-automation-monthly

_nenhum_


## 189 · compute-cost-baselines-daily

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 02:35:00 | succeeded | 0.03 | 1 row |


## 190 · detect-cost-anomalies-hourly

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 11:52:00 | succeeded | 0.01 | 1 row |
| 2027-01-02 10:52:00 | succeeded | 0.01 | 1 row |
| 2027-01-02 09:52:00 | succeeded | 0.01 | 1 row |


## 191 · check-partition-health-daily

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 04:17:00 | succeeded | 0.03 | 0 rows |


## 192 · enforce-budget

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 12:04:00 | succeeded | 0.03 | 1 row |
| 2027-01-02 11:49:00 | succeeded | 0.02 | 1 row |
| 2027-01-02 11:34:00 | succeeded | 0.03 | 1 row |


## 193 · avaliar-regras-de-alerta

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 12:12:00 | succeeded | 0.01 | 1 row |
| 2027-01-02 12:07:00 | succeeded | 0.01 | 1 row |
| 2027-01-02 12:02:00 | succeeded | 0.02 | 1 row |


## 194 · resolve-alertas-parados

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 11:23:00 | succeeded | 0.01 | 1 row |
| 2027-01-02 10:23:00 | succeeded | 0.01 | 1 row |
| 2027-01-02 09:23:00 | succeeded | 0.01 | 1 row |


## 195 · watchdog-de-cron

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 12:07:00 | succeeded | 0.25 | 1 row |
| 2027-01-02 11:52:00 | succeeded | 0.25 | 1 row |
| 2027-01-02 11:37:00 | succeeded | 0.37 | 1 row |


## 196 · lgpd-sar-deadline-check

| início (UTC) | status | duração (s) | mensagem |
|---|---|---|---|
| 2027-01-02 12:11:00 | succeeded | 0.01 | 1 row |
| 2027-01-02 08:11:00 | succeeded | 0.01 | 1 row |
| 2027-01-02 04:11:00 | succeeded | 0.00 | 1 row |


## 197 · lgpd-review-reminders

_nenhum_
