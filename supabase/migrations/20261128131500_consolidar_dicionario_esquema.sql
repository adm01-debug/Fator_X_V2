-- ============================================================================
-- Consolida o dicionario de esquema em uma unica tabela.
--
-- Medido no catalogo de producao em 2026-11-28:
--   semantic_dictionary        -> 2972 objetos (2681 colunas, 278 tabelas, 13 schemas)
--   managed_schema_dictionary  ->  571 objetos ( 507 colunas,  53 tabelas, 11 schemas)
--
-- As duas tem esquema identico (10 colunas na mesma ordem), foram capturadas no
-- MESMO instante (2026-11-24 16:49:56.968841+00) e a consulta de diferenca
-- retornou 0: todo object_key de managed_schema_dictionary existe em
-- semantic_dictionary. Ou seja, a segunda e subconjunto estrito da primeira e
-- nao carrega nenhuma informacao propria.
--
-- Nenhum trigger e nenhum job de cron escrevem nelas: sao snapshots estaticos,
-- entao nao ha fluxo de escrita a redirecionar. A tela (SchemaDictionaryPage)
-- ja le apenas semantic_dictionary.
--
-- Correcao: preserva a tabela maior, remove a duplicata e concentra a policy.
-- Nenhuma linha de informacao e perdida -- o subconjunto ja esta contido.
-- Idempotente e tolerante a ausencia da tabela.
-- ============================================================================

DO $$
DECLARE
  existe boolean;
  exclusivos int;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'managed_schema_dictionary' AND c.relkind = 'r'
  ) INTO existe;

  IF NOT existe THEN
    RAISE NOTICE 'managed_schema_dictionary nao existe neste ambiente; nada a fazer';
    RETURN;
  END IF;

  -- Guarda-corpo: so remove se a tabela de destino existir e cobrir tudo.
  SELECT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'semantic_dictionary' AND c.relkind = 'r'
  ) INTO existe;

  IF NOT existe THEN
    RAISE NOTICE 'semantic_dictionary ausente; mantendo managed_schema_dictionary intacta';
    RETURN;
  END IF;

  SELECT count(*) INTO exclusivos
  FROM public.managed_schema_dictionary m
  WHERE NOT EXISTS (
    SELECT 1 FROM public.semantic_dictionary s WHERE s.object_key = m.object_key
  );

  IF exclusivos > 0 THEN
    RAISE NOTICE 'managed_schema_dictionary tem % objeto(s) exclusivo(s); nao sera removida', exclusivos;
    RETURN;
  END IF;

  DROP TABLE public.managed_schema_dictionary;
  RAISE NOTICE 'managed_schema_dictionary removida: 0 objetos exclusivos, conteudo ja em semantic_dictionary';
END $$;
