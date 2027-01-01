-- VOLTA de 20261228400700_lgpd_prazos_e_revisoes_agendados.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
BEGIN;

-- Os agendamentos criados pela migration (o cron guarda o comando SQL da chamada).
SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname IN ('lgpd-sar-deadline-check', 'lgpd-review-reminders');

-- Definicoes anteriores, iguais as de producao (20261129009000_rotinas_sistema_service_role.sql).
CREATE OR REPLACE FUNCTION public.lgpd_check_sar_deadlines()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_sar RECORD;
    v_days_remaining INTEGER;
BEGIN
    FOR v_sar IN
        SELECT dsr.id, dsr.user_id, dsr.workspace_id, dsr.request_type,
               dsr.deadline_at, dsr.status
        FROM public.data_subject_requests dsr
        WHERE dsr.status = 'processing'
          AND dsr.deadline_at <= (now() + interval '2 days')
    LOOP
        v_days_remaining := (v_sar.deadline_at - now())::integer;

        INSERT INTO public.alerts (
            workspace_id, title, description, severity, category, is_resolved, metadata
        ) VALUES (
            v_sar.workspace_id,
            'LGPD SAR: prazo crítico',
            format(
                'Solicitação de direito do titular (tipo: %s) está com prazo de ' ||
                'resposta em %s dia(s). prazo final: %s',
                v_sar.request_type,
                v_days_remaining,
                v_sar.deadline_at::date
            ),
            CASE WHEN v_days_remaining <= 0 THEN 'critical' ELSE 'high' END,
            'lgpd',
            false,
            jsonb_build_object(
                'sar_id', v_sar.id,
                'user_id', v_sar.user_id,
                'request_type', v_sar.request_type,
                'deadline_at', v_sar.deadline_at
            )
        ) ON CONFLICT DO NOTHING;
    END LOOP;
END;
$function$;


CREATE OR REPLACE FUNCTION public.lgpd_send_review_reminders()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_register RECORD;
    v_workspace RECORD;
    v_days_until_due INTEGER;
BEGIN
    -- Para cada registro de processamento com review devido em <= 7 dias
    FOR v_register IN
        SELECT dpr.id, dpr.workspace_id, dpr.data_category,
               dpr.data_type, dpr.next_review_due,
               dpr.risk_level, dpr.processing_purpose
        FROM public.data_processing_register dpr
        WHERE dpr.next_review_due IS NOT NULL
          AND dpr.next_review_due <= (now() + interval '7 days')
          AND dpr.next_review_due > now()
    LOOP
        -- Notifica admins do workspace (via lgpd_settings)
        FOR v_workspace IN
            SELECT ls.dpo_email, ls.workspace_id, ls.dpo_name
            FROM public.lgpd_settings ls
            WHERE ls.workspace_id = v_register.workspace_id
              AND ls.dpo_email IS NOT NULL
        LOOP
            -- Insere alert para DPO (vai para a tabela alerts)
            BEGIN
                INSERT INTO public.alerts (
                    workspace_id, title, description, severity, category,
                    is_resolved, metadata
                ) VALUES (
                    v_workspace.workspace_id,
                    'LGPD: Revisão de tratamento pendente',
                    format(
                        'O registro de tratamento "%s" (categoria: %s, finalidade: %s, risco: %s) ' ||
                        'precisa ser revisado até %s. Acesse o módulo LGPD para atualizar.',
                        v_register.data_type,
                        v_register.data_category,
                        v_register.processing_purpose,
                        v_register.risk_level,
                        v_register.next_review_due::date
                    ),
                    CASE v_register.risk_level WHEN 'critical' THEN 'critical'
                                               WHEN 'high' THEN 'high'
                                               ELSE 'medium' END,
                    'lgpd',
                    false,
                    jsonb_build_object(
                        'register_id', v_register.id,
                        'due_date', v_register.next_review_due,
                        'dpo_email', v_workspace.dpo_email
                    )
                );
            EXCEPTION WHEN OTHERS THEN
                -- Não bloqueia o cron se a notificação falhar
                RAISE NOTICE 'Failed to send LGPD review reminder: %', SQLERRM;
            END;
        END LOOP;
    END LOOP;
END;
$function$;


REVOKE EXECUTE ON FUNCTION public.lgpd_check_sar_deadlines() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lgpd_check_sar_deadlines() TO service_role;
REVOKE EXECUTE ON FUNCTION public.lgpd_send_review_reminders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lgpd_send_review_reminders() TO service_role;

COMMIT;