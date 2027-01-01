# Views


## internal.agent_daily_metrics (materialized)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | n/a |
| opções |  |
| depende de | public.agent_traces |
| populada | sim |
| comentário |  |


```sql
SELECT agent_id,
    date_trunc('day'::text, created_at) AS day,
    count(*) AS executions,
    count(*) FILTER (WHERE level = 'error'::text) AS errors,
    avg(latency_ms)::numeric(12,2) AS avg_latency_ms,
    percentile_cont(0.95::double precision) WITHIN GROUP (ORDER BY (latency_ms::double precision))::numeric(12,2) AS p95_latency_ms,
    sum(tokens_used) AS total_tokens,
    sum(cost_usd)::numeric(14,6) AS total_cost_usd
   FROM agent_traces
  WHERE created_at > (now() - '90 days'::interval)
  GROUP BY agent_id, (date_trunc('day'::text, created_at));
```

## internal.index_audit_report (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | não |
| opções |  |
| depende de | internal.index_usage_snapshots |
| populada | n/a |
| comentário |  |


```sql
WITH latest AS (
         SELECT DISTINCT ON (index_usage_snapshots.schemaname, index_usage_snapshots.relname, index_usage_snapshots.indexrelname) index_usage_snapshots.id,
            index_usage_snapshots.captured_at,
            index_usage_snapshots.schemaname,
            index_usage_snapshots.relname,
            index_usage_snapshots.indexrelname,
            index_usage_snapshots.idx_scan,
            index_usage_snapshots.idx_tup_read,
            index_usage_snapshots.idx_tup_fetch,
            index_usage_snapshots.index_size_bytes,
            index_usage_snapshots.table_size_bytes,
            index_usage_snapshots.is_unique,
            index_usage_snapshots.is_primary,
            index_usage_snapshots.is_partial
           FROM internal.index_usage_snapshots
          ORDER BY index_usage_snapshots.schemaname, index_usage_snapshots.relname, index_usage_snapshots.indexrelname, index_usage_snapshots.captured_at DESC
        ), first_seen AS (
         SELECT index_usage_snapshots.schemaname,
            index_usage_snapshots.relname,
            index_usage_snapshots.indexrelname,
            min(index_usage_snapshots.captured_at) AS first_captured
           FROM internal.index_usage_snapshots
          GROUP BY index_usage_snapshots.schemaname, index_usage_snapshots.relname, index_usage_snapshots.indexrelname
        )
 SELECT l.schemaname,
    l.relname,
    l.indexrelname,
    l.idx_scan,
    pg_size_pretty(l.index_size_bytes) AS index_size,
    l.index_size_bytes,
    l.is_unique,
    l.is_primary,
    l.is_partial,
    f.first_captured,
    EXTRACT(day FROM now() - f.first_captured)::integer AS days_observed,
        CASE
            WHEN l.is_primary OR l.is_unique THEN 'KEEP: constraint'::text
            WHEN l.is_partial THEN 'REVIEW: partial index (may be intentional)'::text
            WHEN l.idx_scan = 0 AND EXTRACT(day FROM now() - f.first_captured) >= 30::numeric THEN 'DROP CANDIDATE: unused >=30d'::text
            WHEN l.idx_scan < 10 AND EXTRACT(day FROM now() - f.first_captured) >= 30::numeric THEN 'REVIEW: rarely used'::text
            ELSE 'KEEP: active'::text
        END AS recommendation
   FROM latest l
     JOIN first_seen f USING (schemaname, relname, indexrelname);
```

## internal.write_amplification_report (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | não |
| opções |  |
| depende de | internal.table_activity_snapshots |
| populada | n/a |
| comentário |  |


```sql
WITH latest_tbl AS (
         SELECT DISTINCT ON (table_activity_snapshots.schemaname, table_activity_snapshots.relname) table_activity_snapshots.id,
            table_activity_snapshots.captured_at,
            table_activity_snapshots.schemaname,
            table_activity_snapshots.relname,
            table_activity_snapshots.n_tup_ins,
            table_activity_snapshots.n_tup_upd,
            table_activity_snapshots.n_tup_del,
            table_activity_snapshots.n_tup_hot_upd,
            table_activity_snapshots.n_live_tup,
            table_activity_snapshots.n_dead_tup,
            table_activity_snapshots.table_size_bytes,
            table_activity_snapshots.indexes_size_bytes,
            table_activity_snapshots.last_autovacuum,
            table_activity_snapshots.last_autoanalyze
           FROM internal.table_activity_snapshots
          ORDER BY table_activity_snapshots.schemaname, table_activity_snapshots.relname, table_activity_snapshots.captured_at DESC
        ), prev_tbl AS (
         SELECT DISTINCT ON (table_activity_snapshots.schemaname, table_activity_snapshots.relname) table_activity_snapshots.id,
            table_activity_snapshots.captured_at,
            table_activity_snapshots.schemaname,
            table_activity_snapshots.relname,
            table_activity_snapshots.n_tup_ins,
            table_activity_snapshots.n_tup_upd,
            table_activity_snapshots.n_tup_del,
            table_activity_snapshots.n_tup_hot_upd,
            table_activity_snapshots.n_live_tup,
            table_activity_snapshots.n_dead_tup,
            table_activity_snapshots.table_size_bytes,
            table_activity_snapshots.indexes_size_bytes,
            table_activity_snapshots.last_autovacuum,
            table_activity_snapshots.last_autoanalyze
           FROM internal.table_activity_snapshots
          WHERE table_activity_snapshots.captured_at < (now() - '20:00:00'::interval)
          ORDER BY table_activity_snapshots.schemaname, table_activity_snapshots.relname, table_activity_snapshots.captured_at DESC
        )
 SELECT l.relname,
    l.n_tup_ins + l.n_tup_upd + l.n_tup_del - COALESCE(p.n_tup_ins + p.n_tup_upd + p.n_tup_del, 0::bigint) AS writes_last_24h,
    pg_size_pretty(l.indexes_size_bytes) AS indexes_size,
    pg_size_pretty(l.table_size_bytes) AS table_size,
    round(l.indexes_size_bytes::numeric / NULLIF(l.table_size_bytes, 0)::numeric, 2) AS index_to_table_ratio,
    l.n_dead_tup,
    round(l.n_dead_tup::numeric / NULLIF(l.n_live_tup, 0)::numeric, 3) AS dead_ratio,
        CASE
            WHEN (l.n_dead_tup::numeric / NULLIF(l.n_live_tup, 0)::numeric) > 0.2 THEN 'BLOAT WARNING'::text
            WHEN l.indexes_size_bytes > (l.table_size_bytes * 2) THEN 'INDEX-HEAVY'::text
            ELSE 'OK'::text
        END AS status
   FROM latest_tbl l
     LEFT JOIN prev_tbl p USING (schemaname, relname);
```

## public._audit_rls_automation (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de | pg_catalog.pg_policies |
| populada | n/a |
| comentário |  |


```sql
SELECT schemaname,
    tablename,
    policyname,
    cmd
   FROM pg_policies
  WHERE schemaname = 'public'::name AND (tablename = ANY (ARRAY['cron_schedules'::name, 'cron_schedule_executions'::name, 'webhook_endpoints'::name, 'webhook_events'::name, 'dead_letter_queue'::name, 'notifications'::name, 'notification_templates'::name, 'automation_templates'::name, 'installed_templates'::name, 'execution_history'::name, 'connector_registry'::name, 'connector_instances'::name, 'task_queues'::name, 'queue_items'::name, 'batch_jobs'::name]))
  ORDER BY tablename, cmd;
```

## public._audit_security_definer (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de | pg_catalog.pg_roles |
| populada | n/a |
| comentário | ETAPA 2 audit view - funcoes com EXECUTE para anon/authenticated. needs_review=true = requiere atencao. |


```sql
SELECT p.proname AS function_name,
    n.nspname AS schema,
    pg_get_functiondef(p.oid) ~~ '%SET search_path%'::text AS has_search_path,
    NOT pg_get_functiondef(p.oid) ~~ '%SET search_path%'::text AND p.prokind = 'f'::"char" AS needs_review,
    obj_description(p.oid, 'pg_proc'::name) AS comment,
    array_to_string(NULLIF(current_setting('search_path'::text, true), ''::text)::text[], ', '::text) AS current_search_path
   FROM pg_proc p
     JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'::name AND p.prokind = 'f'::"char" AND (EXISTS ( SELECT 1
           FROM pg_roles r
          WHERE has_function_privilege(r.oid, p.oid, 'EXECUTE'::text) AND (r.rolname = ANY (ARRAY['authenticated'::name, 'anon'::name]))))
  ORDER BY (NOT pg_get_functiondef(p.oid) ~~ '%SET search_path%'::text AND p.prokind = 'f'::"char") DESC, p.proname;
```

## public.agent_daily_metrics (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de | internal.agent_daily_metrics, public.agents |
| populada | n/a |
| comentário |  |


```sql
SELECT agent_id,
    day,
    executions,
    errors,
    avg_latency_ms,
    p95_latency_ms,
    total_tokens,
    total_cost_usd
   FROM internal.agent_daily_metrics m
  WHERE (EXISTS ( SELECT 1
           FROM agents a
          WHERE a.id = m.agent_id));
```

## public.agent_memories_v (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de |  |
| populada | n/a |
| comentário |  |


```sql
SELECT NULL::uuid AS id
 LIMIT 0;
```

## public.agent_traces_v (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de |  |
| populada | n/a |
| comentário |  |


```sql
SELECT NULL::uuid AS id
 LIMIT 0;
```

## public.audit_log_safe (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de | public.audit_events, public.audit_log_v2, public.workspace_members |
| populada | n/a |
| comentário |  |


```sql
SELECT ae.id,
    ae.workspace_id,
    ae.user_id,
    ae.event_type AS action,
    ae.resource_type AS resource,
    ae.resource_id,
        CASE
            WHEN pg_input_is_valid(ae.ip_address::text, 'inet'::text) THEN ae.ip_address::text::inet
            ELSE NULL::inet
        END AS ip_address,
    ae.created_at
   FROM audit_events ae
  WHERE ae.workspace_id IS NULL OR (ae.workspace_id IN ( SELECT wm.workspace_id
           FROM workspace_members wm
          WHERE wm.user_id = auth.uid()))
UNION ALL
 SELECT v.id,
    v.workspace_id,
    v.user_id,
    v.action,
    COALESCE(v.entity_type, v.resource_type) AS resource,
    COALESCE(v.resource_id, v.entity_id) AS resource_id,
        CASE
            WHEN pg_input_is_valid(v.ip_address, 'inet'::text) THEN v.ip_address::inet
            ELSE NULL::inet
        END AS ip_address,
    v.created_at
   FROM audit_log_v2 v;
```

## public.audit_log_v (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de |  |
| populada | n/a |
| comentário |  |


```sql
SELECT NULL::uuid AS id
 LIMIT 0;
```

## public.edge_function_slo (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de | public.edge_invocations |
| populada | n/a |
| comentário | SLO de edge functions na janela de 24h. security_invoker: herda a policy de edge_invocations. |


```sql
SELECT function_name,
    count(*) AS invocacoes,
    count(*) FILTER (WHERE NOT ok) AS falhas,
        CASE
            WHEN count(*) > 0 THEN round(count(*) FILTER (WHERE NOT ok)::numeric / count(*)::numeric * 100::numeric, 2)
            ELSE 0::numeric
        END AS taxa_erro_pct,
    COALESCE(percentile_cont(0.50::double precision) WITHIN GROUP (ORDER BY (latency_ms::double precision)), 0::double precision)::integer AS p50_ms,
    COALESCE(percentile_cont(0.95::double precision) WITHIN GROUP (ORDER BY (latency_ms::double precision)), 0::double precision)::integer AS p95_ms,
    COALESCE(percentile_cont(0.99::double precision) WITHIN GROUP (ORDER BY (latency_ms::double precision)), 0::double precision)::integer AS p99_ms,
    max(created_at) AS ultima_invocacao
   FROM edge_invocations
  WHERE created_at >= (now() - '24:00:00'::interval)
  GROUP BY function_name;
```

## public.evento_fila_saude (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | não |
| opções |  |
| depende de | public.evento_entrega |
| populada | n/a |
| comentário | Um resumo por destino: quantos pendentes, falhas, entregues e mortos. Alerta quando `mortos` cresce. |


```sql
SELECT destino,
    count(*) FILTER (WHERE status = 'pendente'::text) AS pendentes,
    count(*) FILTER (WHERE status = 'falha'::text) AS com_falha,
    count(*) FILTER (WHERE status = 'entregue'::text) AS entregues,
    count(*) FILTER (WHERE status = 'morto'::text) AS mortos,
    min(proxima_em) FILTER (WHERE status = ANY (ARRAY['pendente'::text, 'falha'::text])) AS proxima_tentativa,
    max(ultimo_erro) FILTER (WHERE status <> 'entregue'::text) AS ultimo_erro
   FROM evento_entrega
  GROUP BY destino;
```

## public.forum_posts_public (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de | public.forum_posts |
| populada | n/a |
| comentário |  |


```sql
SELECT id,
    thread_id,
    parent_post_id,
    body,
    author_name,
    is_answer,
    upvotes,
    created_at,
    updated_at
   FROM forum_posts;
```

## public.forum_posts_safe (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de | public.forum_posts |
| populada | n/a |
| comentário |  |


```sql
SELECT id,
    thread_id,
    author_id,
        CASE
            WHEN author_name ~* '@'::text THEN 'Membro'::text
            ELSE author_name
        END AS author_name,
    body,
    is_answer,
    upvotes,
    parent_post_id,
    created_at,
    updated_at
   FROM forum_posts
  WHERE is_published;
```

## public.forum_threads_public (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de | public.forum_threads |
| populada | n/a |
| comentário |  |


```sql
SELECT id,
    help_center_id,
    title,
    body,
    category,
    author_name,
    is_pinned,
    is_locked,
    is_resolved,
    view_count,
    reply_count,
    upvotes,
    last_activity_at,
    created_at
   FROM forum_threads;
```

## public.forum_threads_safe (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de | public.forum_threads |
| populada | n/a |
| comentário |  |


```sql
SELECT id,
    help_center_id,
    author_id,
        CASE
            WHEN author_name ~* '@'::text THEN 'Membro'::text
            ELSE author_name
        END AS author_name,
    title,
    body,
    category,
    is_pinned,
    is_locked,
    is_resolved,
    view_count,
    reply_count,
    upvotes,
    last_activity_at,
    created_at
   FROM forum_threads
  WHERE is_published;
```

## public.ia_credito_saldo (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de | public.ia_credito_lancamento |
| populada | n/a |
| comentário |  |


```sql
SELECT dp_colaborador_id,
    COALESCE(sum(tokens) FILTER (WHERE tipo <> 'medicao'::text), 0::numeric)::bigint AS saldo_tokens,
    max(criado_em) AS ultimo_lancamento_em
   FROM ia_credito_lancamento
  GROUP BY dp_colaborador_id;
```

## public.knowledge_graph_health (materialized)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | n/a |
| opções |  |
| depende de | public.knowledge_entities, public.knowledge_relations |
| populada | sim |
| comentário | Autograph-style graph health score 0-100 por workspace (refresh diário) |


```sql
WITH ent AS (
         SELECT knowledge_entities.workspace_id,
            knowledge_entities.id,
            knowledge_entities.entity_type,
            knowledge_entities.updated_at,
            knowledge_entities.properties
           FROM knowledge_entities
          WHERE knowledge_entities.workspace_id IS NOT NULL
        ), rel AS (
         SELECT ke.workspace_id,
            kr.source_id,
            kr.target_id
           FROM knowledge_relations kr
             JOIN knowledge_entities ke ON ke.id = kr.source_id
          WHERE ke.workspace_id IS NOT NULL
        ), orphans AS (
         SELECT e.workspace_id,
            20.0 * (1.0 - COALESCE((( SELECT count(*)::numeric AS count
                   FROM ent e2
                  WHERE e2.workspace_id = e.workspace_id AND NOT (EXISTS ( SELECT 1
                           FROM rel r
                          WHERE r.workspace_id = e2.workspace_id AND (r.source_id = e2.id OR r.target_id = e2.id))))) / NULLIF(( SELECT count(*) AS count
                   FROM ent e3
                  WHERE e3.workspace_id = e.workspace_id), 0)::numeric, 0::numeric)) AS orphans_score
           FROM ent e
          GROUP BY e.workspace_id
        ), broken AS (
         SELECT ke.workspace_id,
            20.0 * (1.0 - COALESCE((( SELECT count(*)::numeric AS count
                   FROM knowledge_relations kr2
                     JOIN knowledge_entities kes ON kes.id = kr2.source_id
                  WHERE kes.workspace_id = ke.workspace_id AND NOT (EXISTS ( SELECT 1
                           FROM knowledge_entities ket
                          WHERE ket.id = kr2.target_id)))) / NULLIF(( SELECT count(*) AS count
                   FROM knowledge_relations kr3
                     JOIN knowledge_entities kes3 ON kes3.id = kr3.source_id
                  WHERE kes3.workspace_id = ke.workspace_id), 0)::numeric, 0::numeric)) AS broken_links_score
           FROM ent ke
          GROUP BY ke.workspace_id
        ), freshness AS (
         SELECT ent.workspace_id,
            20.0 * COALESCE(count(*) FILTER (WHERE ent.updated_at >= (now() - '90 days'::interval))::numeric / NULLIF(count(*), 0)::numeric, 0::numeric) AS freshness_score
           FROM ent
          GROUP BY ent.workspace_id
        ), coverage AS (
         SELECT ent.workspace_id,
            20.0 * COALESCE(count(*) FILTER (WHERE ent.entity_type IS NOT NULL AND ent.entity_type <> ''::text AND ent.properties ? 'tags'::text)::numeric / NULLIF(count(*), 0)::numeric, 0::numeric) AS coverage_score
           FROM ent
          GROUP BY ent.workspace_id
        ), dedup AS (
         SELECT e.workspace_id,
            20.0 * (1.0 - COALESCE((( SELECT count(*)::numeric - count(DISTINCT (lower(e2.name) || '::'::text) || e2.entity_type)::numeric
                   FROM knowledge_entities e2
                  WHERE e2.workspace_id = e.workspace_id)) / NULLIF(( SELECT count(*) AS count
                   FROM knowledge_entities e3
                  WHERE e3.workspace_id = e.workspace_id), 0)::numeric, 0::numeric)) AS dedup_score
           FROM ent e
          GROUP BY e.workspace_id
        )
 SELECT o.workspace_id,
    round(o.orphans_score, 1) AS orphans_score,
    round(b.broken_links_score, 1) AS broken_links_score,
    round(d.dedup_score, 1) AS dedup_score,
    round(f.freshness_score, 1) AS freshness_score,
    round(c.coverage_score, 1) AS coverage_score,
    round(o.orphans_score + b.broken_links_score + d.dedup_score + f.freshness_score + c.coverage_score, 1) AS total_score,
    now() AS computed_at
   FROM orphans o
     JOIN broken b USING (workspace_id)
     JOIN dedup d USING (workspace_id)
     JOIN freshness f USING (workspace_id)
     JOIN coverage c USING (workspace_id);
```

## public.knowledge_graph_health_v (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de | public.knowledge_graph_health, public.workspace_members |
| populada | n/a |
| comentário |  |


```sql
SELECT workspace_id,
    orphans_score,
    broken_links_score,
    dedup_score,
    freshness_score,
    coverage_score,
    total_score,
    computed_at
   FROM knowledge_graph_health h
  WHERE (EXISTS ( SELECT 1
           FROM workspace_members wm
          WHERE wm.workspace_id = h.workspace_id AND wm.user_id = (( SELECT auth.uid() AS uid))));
```

## public.llm_cost_by_caller (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de | public.usage_records, public.workspace_members |
| populada | n/a |
| comentário |  |


```sql
SELECT workspace_id,
    COALESCE(NULLIF(metadata ->> 'caller'::text, ''::text), 'external'::text) AS caller,
    COALESCE(metadata ->> 'provider'::text, 'unknown'::text) AS provider,
    COALESCE(metadata ->> 'model'::text, 'unknown'::text) AS model,
    date_trunc('day'::text, created_at) AS day,
    count(*) AS calls,
    sum(tokens) AS tokens,
    sum(cost_usd)::numeric(14,6) AS cost_usd
   FROM usage_records ur
  WHERE record_type = 'llm_call'::text AND (workspace_id IN ( SELECT wm.workspace_id
           FROM workspace_members wm
          WHERE wm.user_id = (( SELECT auth.uid() AS uid))))
  GROUP BY workspace_id, (COALESCE(NULLIF(metadata ->> 'caller'::text, ''::text), 'external'::text)), (COALESCE(metadata ->> 'provider'::text, 'unknown'::text)), (COALESCE(metadata ->> 'model'::text, 'unknown'::text)), (date_trunc('day'::text, created_at));
```

## public.oncall_schedule_safe (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de | public.oncall_schedule, public.oncall_schedule_emails |
| populada | n/a |
| comentário |  |


```sql
SELECT os.id,
    os.workspace_id,
    os.user_id,
    os.user_name,
    os.starts_at,
    os.ends_at,
    os.escalation_order,
    os.notes,
    os.created_by,
    os.created_at,
    oce.user_email
   FROM oncall_schedule os
     LEFT JOIN oncall_schedule_emails oce ON oce.schedule_id = os.id AND (oce.user_id = auth.uid() OR is_workspace_admin(auth.uid(), os.workspace_id))
  WHERE (os.workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids));
```

## public.skill_registry_safe (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de | public.skill_registry |
| populada | n/a |
| comentário |  |


```sql
SELECT id,
    name,
    slug,
    description,
    category,
    author,
    version,
    tags,
    install_count,
    rating,
    skill_config,
    is_verified,
    is_public,
    created_by,
    created_at,
    updated_at,
        CASE
            WHEN created_by = auth.uid() THEN mcp_server_url
            ELSE NULL::text
        END AS mcp_server_url
   FROM skill_registry sr;
```

## public.slack_dispatch_health (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de | public.audit_events, public.workspace_members |
| populada | n/a |
| comentário |  |


```sql
SELECT workspace_id,
    COALESCE(sum((metadata ->> 'successes'::text)::integer), 0::bigint) AS successes,
    COALESCE(sum((metadata ->> 'failures'::text)::integer), 0::bigint) AS failures,
    count(*) AS total_dispatches,
    max(created_at) AS last_dispatch_at
   FROM audit_events
  WHERE event_type = 'slack_integration'::text AND action = 'alert_dispatched'::text AND created_at > (now() - '24:00:00'::interval) AND (workspace_id IN ( SELECT wm.workspace_id
           FROM workspace_members wm
          WHERE wm.user_id = (( SELECT auth.uid() AS uid))))
  GROUP BY workspace_id;
```

## public.slack_dlq_stats (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de | public.slack_dispatch_dlq |
| populada | n/a |
| comentário | Resumo por workspace da fila de despacho Slack (pendentes, mortas apos 5 tentativas, resolvidas). Consumida por SlackDlqPanel. |


```sql
SELECT workspace_id,
    count(*) FILTER (WHERE resolved_at IS NULL AND attempts < 5) AS pending,
    count(*) FILTER (WHERE resolved_at IS NULL AND attempts >= 5) AS dead,
    count(*) FILTER (WHERE resolved_at IS NOT NULL) AS resolved,
    max(created_at) FILTER (WHERE resolved_at IS NULL) AS oldest_pending_at,
    max(attempts) FILTER (WHERE resolved_at IS NULL) AS max_attempts
   FROM slack_dispatch_dlq
  GROUP BY workspace_id;
```

## public.slo_metrics_hourly (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de | public.agent_traces |
| populada | n/a |
| comentário | Hourly SLO aggregation per user/agent. Uses invoker rights - inherits RLS from agent_traces. |


```sql
SELECT date_trunc('hour'::text, created_at) AS bucket_hour,
    user_id,
    agent_id,
    count(*) AS total_traces,
    count(*) FILTER (WHERE level = 'error'::text) AS error_count,
        CASE
            WHEN count(*) > 0 THEN round(count(*) FILTER (WHERE level <> 'error'::text)::numeric / count(*)::numeric * 100::numeric, 2)
            ELSE 100::numeric
        END AS success_rate,
    COALESCE(percentile_cont(0.50::double precision) WITHIN GROUP (ORDER BY (latency_ms::double precision)), 0::double precision)::integer AS p50_latency_ms,
    COALESCE(percentile_cont(0.95::double precision) WITHIN GROUP (ORDER BY (latency_ms::double precision)), 0::double precision)::integer AS p95_latency_ms,
    COALESCE(percentile_cont(0.99::double precision) WITHIN GROUP (ORDER BY (latency_ms::double precision)), 0::double precision)::integer AS p99_latency_ms,
    COALESCE(sum(cost_usd), 0::numeric)::numeric(12,4) AS total_cost_usd,
    COALESCE(sum(tokens_used), 0::bigint) AS total_tokens
   FROM agent_traces
  WHERE latency_ms IS NOT NULL
  GROUP BY (date_trunc('hour'::text, created_at)), user_id, agent_id;
```

## public.trace_events_v (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de |  |
| populada | n/a |
| comentário |  |


```sql
SELECT NULL::uuid AS id
 LIMIT 0;
```

## public.usage_records_cost_safe (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de | public.usage_records |
| populada | n/a |
| comentário |  |


```sql
SELECT id,
    workspace_id,
    agent_id,
    record_type,
    tokens,
    created_at,
        CASE
            WHEN is_workspace_admin(auth.uid(), workspace_id) THEN cost_usd
            ELSE NULL::numeric
        END AS cost_usd,
        CASE
            WHEN is_workspace_admin(auth.uid(), workspace_id) THEN metadata
            ELSE '{}'::jsonb
        END AS metadata
   FROM usage_records ur;
```

## public.webhook_endpoints_public (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de | public.webhook_endpoints |
| populada | n/a |
| comentário | Etapa 067: webhook_endpoints sem a coluna secret. Use esta view no cliente. |


```sql
SELECT id,
    name,
    description,
    path,
    methods,
    auth_type,
    auth_config,
    status,
    target_type,
    target_id,
    target_config,
    transform_script,
    rate_limit_per_minute,
    request_count,
    last_triggered_at,
    ip_whitelist,
    headers_filter,
    created_by,
    workspace_id,
    user_id,
    created_at,
    updated_at,
    is_public
   FROM webhook_endpoints;
```

## public.workspace_members_directory (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de | public.workspace_member_emails, public.workspace_members |
| populada | n/a |
| comentário |  |


```sql
SELECT wm.id,
    wm.workspace_id,
    wm.user_id,
    wm.role,
    wm.name,
    wme.email,
    wm.accepted_at
   FROM workspace_members wm
     LEFT JOIN workspace_member_emails wme ON wme.member_id = wm.id AND (wme.user_id = auth.uid() OR is_workspace_admin(auth.uid(), wm.workspace_id))
  WHERE (wm.workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids));
```

## public.workspace_members_public (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de | public.workspace_members |
| populada | n/a |
| comentário |  |


```sql
SELECT id,
    workspace_id,
    user_id,
    role,
    name
   FROM workspace_members;
```

## public.workspace_members_safe (view)

| campo | valor |
|---|---|
| owner | postgres |
| security_invoker | sim |
| opções | security_invoker=true |
| depende de | public.workspace_member_emails, public.workspace_members |
| populada | n/a |
| comentário |  |


```sql
SELECT wm.id,
    wm.workspace_id,
    wm.user_id,
    wm.role,
    wm.name,
    wm.invited_at,
    wm.accepted_at,
    wme.email
   FROM workspace_members wm
     LEFT JOIN workspace_member_emails wme ON wme.member_id = wm.id AND (wme.user_id = auth.uid() OR is_workspace_admin(auth.uid(), wm.workspace_id))
  WHERE (wm.workspace_id IN ( SELECT get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids));
```
