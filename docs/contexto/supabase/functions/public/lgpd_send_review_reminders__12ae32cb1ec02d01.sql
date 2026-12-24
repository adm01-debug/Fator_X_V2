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
$function$
