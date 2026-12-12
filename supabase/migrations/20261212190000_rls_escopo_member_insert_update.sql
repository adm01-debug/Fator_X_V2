-- TEN-01 / TEN-02 (docs/qa/06-REVALIDACAO.md).
--
-- Origem do defeito: 20260905120000 aplicou RLS + policies em massa com WITH CHECK frouxo:
--   INSERT ... WITH CHECK (workspace_id IN (SELECT get_user_workspace_ids(auth.uid())))
--     -> membro do workspace cria linha em nome de OUTRO usuario, sem prova de autoria.
--   UPDATE ... USING (user_id = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id))
--            WITH CHECK (workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))
--                        OR user_id = auth.uid())
--     -> o ramo user_id = auth.uid() do WITH CHECK deixa mover a propria linha para um
--        workspace de terceiro: o escopo de workspace nao era reexigido no destino.
--
-- Molde endurecido ja aplicado tabela por tabela pelos agentes anteriores:
--   data_subject_requests -> 20261129023000:150-168
--   oncall_schedule       -> 20261130140000 (S7 do docs/AUDITORIA-BACKEND-SENIOR.md)
-- Esta migration generaliza o mesmo predicado para as demais tabelas public que ainda
-- carregam as policies <tabela>_member_insert / <tabela>_member_update originais.
--
-- Predicados (SELECT, DELETE e o USING do UPDATE nao mudam):
--   INSERT: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))
--           AND (user_id = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id))
--   UPDATE: WITH CHECK workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))
--           OR (workspace_id IS NULL AND user_id = auth.uid())
--
-- O ramo "workspace_id IS NULL AND user_id = auth.uid()" do UPDATE permite manter a propria
-- linha orfa (247 colunas workspace_id nulaveis em public); em tabela NOT NULL ele e inerte.
--
-- Idempotente (DROP POLICY IF EXISTS + CREATE) e tolerante: erro em uma tabela vira NOTICE
-- e nao derruba as demais. Tabelas com policy propria de anti-escalacao ficam de fora.

DO $$
DECLARE
  r record;
  v_ins int := 0;
  v_upd int := 0;
  v_skip text := '';
  v_err text := '';
  v_has_wid boolean;
  v_has_uid boolean;
BEGIN
  FOR r IN
    SELECT p.tablename, p.policyname
      FROM pg_policies p
     WHERE p.schemaname = 'public'
       AND p.policyname IN (p.tablename || '_member_insert', p.tablename || '_member_update')
       AND p.tablename NOT IN (
         'workspace_members', 'user_roles', 'rate_limit_entries',
         'data_subject_requests', 'oncall_schedule'
       )
     ORDER BY 1, 2
  LOOP
    BEGIN
      SELECT count(*) FILTER (WHERE a.attname = 'workspace_id') > 0,
             count(*) FILTER (WHERE a.attname = 'user_id') > 0
        INTO v_has_wid, v_has_uid
        FROM pg_attribute a
       WHERE a.attrelid = format('public.%I', r.tablename)::regclass
         AND a.attnum > 0
         AND NOT a.attisdropped;

      IF NOT v_has_wid OR NOT v_has_uid THEN
        v_skip := v_skip || r.policyname || ' (sem user_id/workspace_id)' || E'\n';
        CONTINUE;
      END IF;

      IF r.policyname = r.tablename || '_member_insert' THEN
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, r.tablename);
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK ('
          'workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))'
          ' AND (user_id = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id)))',
          r.policyname, r.tablename);
        v_ins := v_ins + 1;
      ELSE
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, r.tablename);
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated'
          ' USING (user_id = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id))'
          ' WITH CHECK (workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))'
          ' OR (workspace_id IS NULL AND user_id = auth.uid()))',
          r.policyname, r.tablename);
        v_upd := v_upd + 1;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      v_err := v_err || r.policyname || ': ' || SQLERRM || E'\n';
    END;
  END LOOP;

  RAISE NOTICE 'TEN-01/02: % INSERT e % UPDATE endurecidos. Puladas: %. Erros: %',
    v_ins, v_upd,
    coalesce(nullif(v_skip, ''), 'nenhuma'),
    coalesce(nullif(v_err, ''), 'nenhum');
END $$;
