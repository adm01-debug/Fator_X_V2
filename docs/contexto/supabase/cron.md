# Cron (pg_cron)

Horários em UTC. Execuções recentes em `cron-runs.md`.

| id | nome | schedule | ativo | database | usuário | comando |
|---|---|---|---|---|---|---|
| 1 | rate-limit-cleanup-hourly | `5 * * * *` | sim | postgres | postgres | `SELECT public.cleanup_rate_limit_entries()` |
| 2 | auth-attempts-cleanup-daily | `15 3 * * *` | sim | postgres | postgres | `SELECT public.cleanup_old_auth_attempts()` |
| 19 | slack-ephemeral-cleanup | `0 4 * * *` | sim | postgres | postgres | `SELECT internal.cleanup_slack_ephemeral();` |
| 31 | purge-crm-cadence-runs-daily | `17 4 * * *` | não | postgres | postgres | `SELECT internal.purge_crm_cadence_runs(90)` |
| 145 | drop-old-partitions | `0 4 2 * *` | não | postgres | postgres | `SELECT internal.drop_old_partitions(90);` |
| 146 | capture-perf-snapshot | `30 3 * * *` | sim | postgres | postgres | `SELECT internal.capture_perf_snapshot();` |
| 147 | check-db-bloat | `45 3 * * *` | sim | postgres | postgres | `SELECT internal.check_bloat_and_alert();` |
| 148 | prune-perf-snapshots | `0 4 * * 0` | não | postgres | postgres | `SELECT internal.prune_perf_snapshots();` |
| 149 | capture-perf-snapshot-daily | `15 3 * * *` | sim | postgres | postgres | `SELECT internal.capture_perf_snapshot();` |
| 150 | sample-rollback-stats | `* * * * *` | sim | postgres | postgres | `SELECT internal.sample_rollback_stats();` |
| 151 | sample-wal-stats | `* * * * *` | sim | postgres | postgres | `SELECT internal.sample_wal_stats();` |
| 152 | prune-wal-snapshots | `17 3 * * *` | não | postgres | postgres | `SELECT internal.prune_wal_snapshots();` |
| 153 | cleanup-orphan-sessions | `*/10 * * * *` | sim | postgres | postgres | `SELECT internal.cleanup_orphan_sessions();` |
| 155 | slack-cleanup-dedupe | `*/15 * * * *` | sim | postgres | postgres | `SELECT internal.slack_cleanup_dedupe();` |
| 156 | capture-db-health-every-5min | `*/5 * * * *` | sim | postgres | postgres | `SELECT internal.capture_db_health_sample();` |
| 157 | prune-db-health-samples-daily | `20 3 * * *` | não | postgres | postgres | `SELECT internal.prune_db_health_samples();` |
| 158 | detect-health-trend-every-15min | `*/15 * * * *` | sim | postgres | postgres | `SELECT internal.detect_health_trend_and_alert();` |
| 159 | smoke-test-health-alerts-every-6h | `7 */6 * * *` | sim | postgres | postgres | `SELECT internal.smoke_test_health_alerts();` |
| 160 | smoke-test-wal-every-6h | `13 */6 * * *` | sim | postgres | postgres | `SELECT internal.smoke_test_wal_growth();` |
| 161 | smoke-test-conn-every-6h | `19 */6 * * *` | sim | postgres | postgres | `SELECT internal.smoke_test_connections_saturation();` |
| 162 | detect-slo-breach-every-15min | `3,18,33,48 * * * *` | sim | postgres | postgres | `SELECT internal.detect_slo_breach_and_alert();` |
| 163 | ensure-monthly-partitions | `0 3 1 * *` | sim | postgres | postgres | `SELECT internal.ensure_monthly_partitions(12);` |
| 164 | prune-traces-retention-daily | `10 3 * * *` | não | postgres | postgres | `SELECT public.run_prune_traces_retention_monitored(90);` |
| 165 | retention-job-health-watchdog | `40 * * * *` | não | postgres | postgres | `SELECT public.check_retention_job_health();` |
| 166 | refresh-knowledge-graph-health-daily | `20 3 * * *` | sim | postgres | postgres | `SELECT public.refresh_knowledge_graph_health();` |
| 168 | slack-dlq-retry | `*/5 * * * *` | sim | postgres | postgres | `         SELECT net.http_post(           url := 'https://qdlnzopxrlsoljcrcmzv.supabase.co/functions/v1/slack-dlq-retry',           headers := jsonb_build_object(             'Content-Type', 'application/json',             'x-cron-secret', (SELECT token FROM internal.cron_tokens WHERE name = 'slack-dlq-retry')           ),           body := '{}'::jsonb,           timeout_milliseconds := 25000         );       ` |
| 169 | cron-executor-tick | `* * * * *` | sim | postgres | postgres | `         SELECT net.http_post(           url := 'https://qdlnzopxrlsoljcrcmzv.supabase.co/functions/v1/cron-executor',           headers := jsonb_build_object(             'Content-Type', 'application/json',             'x-cron-secret', (SELECT token FROM internal.cron_tokens WHERE name = 'cron-executor-tick')           ),           body := '{}'::jsonb,           timeout_milliseconds := 25000         );       ` |
| 170 | rag-embed-backfill | `*/15 * * * *` | sim | postgres | postgres | `         SELECT net.http_post(           url := 'https://qdlnzopxrlsoljcrcmzv.supabase.co/functions/v1/rag-embed-backfill',           headers := jsonb_build_object(             'Content-Type', 'application/json',             'x-cron-secret', (SELECT token FROM internal.cron_tokens WHERE name = 'rag-embed-backfill')           ),           body := '{}'::jsonb,           timeout_milliseconds := 25000         );       ` |
| 171 | purge-telemetry-daily | `20 3 * * *` | não | postgres | postgres | `SELECT internal.purge_telemetry();` |
| 177 | purge-edge-invocations-daily | `35 3 * * *` | não | postgres | postgres | `SELECT internal.purge_edge_invocations();` |
| 178 | ia-creditos-renovacao-mensal | `0 4 1 * *` | sim | postgres | postgres | `SELECT public.ia_creditos_renovar_mensal()` |
| 179 | ia-creditos-eventos | `*/5 * * * *` | sim | postgres | postgres | `SELECT public.ia_creditos_processar_inbox(200)` |
| 183 | autograph_recompute_tier_daily | `15 4 * * *` | sim | postgres | postgres | `SELECT public.recompute_memory_tier();` |
| 184 | eventos-despachante | `* * * * *` | sim | postgres | postgres | `SELECT public.eventos_despachar_cron()` |
