-- L10-072: a carteira de creditos de IA e o dicionario semantico sao da empresa
-- inteira (nao tem workspace_id), mas bastava ser admin de UM workspace qualquer
-- para ler e, pelas RPCs, mudar a regra e aprovar pedido. Medido em 27/12/2026:
-- 9 pessoas sao workspace_admin, 4 delas fora de platform_admins.
-- Cada bloco e idempotente; as linhas "self" (o proprio colaborador) nao mudam.

DO $$
DECLARE
  t text;
  p text;
BEGIN
  FOR t, p IN
    SELECT * FROM (VALUES
      ('ia_credito_colaborador', 'ia_credito_colaborador_admin'),
      ('ia_credito_lancamento', 'ia_credito_lancamento_admin'),
      ('ia_credito_pedido_extra', 'ia_credito_pedido_extra_admin'),
      ('ia_credito_regra', 'ia_credito_regra_admin'),
      ('semantic_dictionary', 'admin_read_dictionary')
    ) AS v(t, p)
  LOOP
    CONTINUE WHEN to_regclass('public.' || t) IS NULL;
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', p, t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated '
      || 'USING (public.is_platform_admin((SELECT auth.uid())))', p, t);
  END LOOP;
END $$;

-- RPCs: troca somente a checagem, preservando o corpo em vigor (dono, grants e
-- search_path inclusos).
DO $$
DECLARE
  assinatura text;
  alvo regprocedure;
  def text;
BEGIN
  FOREACH assinatura IN ARRAY ARRAY[
    'public.ia_creditos_painel()',
    'public.ia_creditos_salvar_regra(jsonb)',
    'public.ia_creditos_decidir_pedido(uuid,boolean,text)'
  ] LOOP
    alvo := to_regprocedure(assinatura);
    CONTINUE WHEN alvo IS NULL;
    def := pg_get_functiondef(alvo);
    IF def ~ 'public\.is_workspace_admin\(auth\.uid\(\)\)' THEN
      EXECUTE replace(def, 'public.is_workspace_admin(auth.uid())',
                           'public.is_platform_admin(auth.uid())');
    END IF;
    IF pg_get_functiondef(alvo) !~ 'is_platform_admin\(auth\.uid\(\)\)' THEN
      RAISE EXCEPTION 'checagem de admin nao trocada em %', assinatura;
    END IF;
  END LOOP;
END $$;
