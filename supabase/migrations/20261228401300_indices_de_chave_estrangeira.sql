-- L02-098: ~100 FKs de public sem indice de cobertura (medido em 27/12/2026).
-- Cria um indice por FK descoberta; as tabelas tem poucas linhas, entao o lock
-- e curto. Rodar de novo nao cria nada.

-- Volta: docs/db/voltas/20261228401300_indices_de_chave_estrangeira.sql
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.conrelid::regclass AS tabela,
           left(c.conname, 59) || '_idx' AS indice,
           (SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY k.ordem)
              FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ordem)
              JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum) AS colunas
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
     WHERE c.contype = 'f'
       AND t.relnamespace = 'public'::regnamespace
       AND NOT t.relispartition
       AND NOT EXISTS (
         SELECT 1 FROM pg_index i
          WHERE i.indrelid = c.conrelid
            AND i.indpred IS NULL
            AND (i.indkey::int2[])[0:cardinality(c.conkey) - 1] @> c.conkey)
  LOOP
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %s (%s)', r.indice, r.tabela, r.colunas);
  END LOOP;
END $$;
