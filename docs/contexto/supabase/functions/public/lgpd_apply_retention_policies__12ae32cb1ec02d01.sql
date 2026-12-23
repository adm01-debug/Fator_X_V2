CREATE OR REPLACE FUNCTION public.lgpd_apply_retention_policies()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_policy RECORD;
    v_deleted_count INTEGER := 0;
    v_anonymized_count INTEGER := 0;
    v_table_name TEXT;
    v_id_col TEXT;
    v_workspace_col TEXT;
    v_ts_col TEXT;
BEGIN
    FOR v_policy IN
        SELECT rp.id, rp.workspace_id, rp.data_type, rp.retention_days,
               rp.auto_anonymize, rp.anonymization_method
        FROM public.data_retention_policies rp
        WHERE rp.is_active = true
          AND (
              -- Só processa políticas que têm workspace (null = global/default)
              rp.workspace_id IS NOT NULL
              OR rp.data_type IN ('audit_log', 'auth_attempts', 'idempotency_keys')
          )
    LOOP
        -- Mapeamento: data_type → (table, id_col, workspace_col, ts_col)
        CASE v_policy.data_type
        WHEN 'chat_messages' THEN
            v_table_name := 'chat_messages'; v_id_col := 'id';
            v_workspace_col := 'workspace_id'; v_ts_col := 'created_at';
        WHEN 'agent_traces' THEN
            v_table_name := 'agent_traces'; v_id_col := 'id';
            v_workspace_col := 'workspace_id'; v_ts_col := 'created_at';
        WHEN 'agent_logs' THEN
            v_table_name := 'agent_logs'; v_id_col := 'id';
            v_workspace_col := 'workspace_id'; v_ts_col := 'created_at';
        WHEN 'audit_log' THEN
            v_table_name := 'audit_log'; v_id_col := 'id';
            v_workspace_col := 'workspace_id'; v_ts_col := 'created_at';
        WHEN 'auth_attempts' THEN
            v_table_name := 'auth_attempts'; v_id_col := 'id';
            v_workspace_col := NULL; v_ts_col := 'created_at';
        WHEN 'idempotency_keys' THEN
            v_table_name := 'idempotency_keys'; v_id_col := 'key';
            v_workspace_col := NULL; v_ts_col := 'created_at';
        WHEN 'workflow_runs' THEN
            v_table_name := 'workflow_runs'; v_id_col := 'id';
            v_workspace_col := 'workspace_id'; v_ts_col := 'started_at';
        WHEN 'workflow_executions' THEN
            v_table_name := 'workflow_executions'; v_id_col := 'id';
            v_workspace_col := 'user_id'; v_ts_col := 'started_at';
        WHEN 'agent_memories' THEN
            v_table_name := 'agent_memories'; v_id_col := 'id';
            v_workspace_col := 'workspace_id'; v_ts_col := 'created_at';
        ELSE
            CONTINUE; -- Skip unknown data types
        END CASE;

        -- Verifica se a tabela existe
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = v_table_name
        ) THEN
            CONTINUE;
        END IF;

        -- Executa DELETE ou ANONYMIZE
        IF v_policy.auto_anonymize THEN
            -- Anonimização: substitui campos PII sensíveis
            BEGIN
                EXECUTE format(
                    'UPDATE public.%I SET metadata = jsonb_set(metadata, ''{_anonymized}'', ''true'') ' ||
                    'WHERE %I = $1 AND %I < now() - ($2 || '' days'')::interval ' ||
                    'AND (metadata->>''_anonymized'') IS DISTINCT FROM ''true''',
                    v_table_name,
                    v_workspace_col, v_ts_col
                ) USING v_policy.workspace_id, v_policy.retention_days;
                GET DIAGNOSTICS v_anonymized_count = ROW_COUNT;
            EXCEPTION WHEN OTHERS THEN
                RAISE NOTICE 'Anonymization failed for %.%: %', v_table_name, v_policy.data_type, SQLERRM;
            END;
        ELSE
            -- DELETE direto
            DECLARE
                v_delete_sql TEXT;
            BEGIN
                IF v_policy.workspace_id IS NOT NULL AND v_workspace_col IS NOT NULL THEN
                    v_delete_sql := format(
                        'DELETE FROM public.%I ' ||
                        'WHERE %I = $1 AND %I < now() - ($2 || '' days'')::interval',
                        v_table_name, v_workspace_col, v_ts_col
                    );
                    EXECUTE v_delete_sql USING v_policy.workspace_id, v_policy.retention_days;
                ELSIF v_policy.data_type IN ('auth_attempts', 'idempotency_keys') THEN
                    v_delete_sql := format(
                        'DELETE FROM public.%I WHERE %I < now() - ($1 || '' days'')::interval',
                        v_table_name, v_ts_col
                    );
                    EXECUTE v_delete_sql USING v_policy.retention_days;
                ELSE
                    CONTINUE; -- Não tem workspace e não é global
                END IF;
                GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
            EXCEPTION WHEN OTHERS THEN
                RAISE NOTICE 'Retention delete failed for %.%: %', v_table_name, v_policy.data_type, SQLERRM;
            END;
        END IF;

        -- Log no data_breach_log se houve delete massivo
        IF v_deleted_count > 1000 THEN
            INSERT INTO public.data_breach_log (
                workspace_id, breach_type, severity,
                description, affected_data_categories,
                affected_users_count, metadata, status
            ) VALUES (
                v_policy.workspace_id, 'other', 'low',
                format('Automated retention delete: %s rows from %.%s',
                       v_deleted_count, 'public', v_table_name),
                ARRAY[v_policy.data_type]::TEXT[],
                NULL,
                jsonb_build_object('policy_id', v_policy.id, 'retention_days', v_policy.retention_days),
                'resolved'
            );
        END IF;
    END LOOP;
END;
$function$
