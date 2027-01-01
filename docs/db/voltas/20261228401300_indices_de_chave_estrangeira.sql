-- VOLTA de 20261228401300_indices_de_chave_estrangeira.sql.
-- Nao e migration: rodar a mao, com o dono, e so quando for voltar de verdade.
-- Pode rodar duas vezes sem erro. Depois da volta a versao continua em
-- supabase_migrations.schema_migrations: para aplicar de novo, crie migration nova.
-- Desfaz exatamente o que a migration criou: os indices `<conname cortado em 59>_idx`
-- para FKs de public sem cobertura. Indices com outro nome ficam.
DO $volta$
DECLARE
  r record;
  idx text;
  cols text;
BEGIN
  FOR r IN
    SELECT c.conname, c.conrelid::regclass AS tabela,
           left(c.conname, 59) || '_idx' AS indice,
           (SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY k.ordem)
              FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ordem)
              JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum) AS colunas
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
     WHERE c.contype = 'f'
       AND t.relnamespace = 'public'::regnamespace
       AND NOT t.relispartition
  LOOP
    idx := r.indice;
    cols := r.colunas;
    IF EXISTS (
      SELECT 1
        FROM pg_index i
        JOIN pg_class ic ON ic.oid = i.indexrelid
        JOIN pg_namespace n ON n.oid = ic.relnamespace
       WHERE i.indrelid = r.tabela::regclass
         AND ic.relname = idx
         AND n.nspname = 'public'
         AND i.indisvalid
         AND i.indisready
         AND i.indpred IS NULL
         AND i.indexprs IS NULL
         AND NOT i.indisunique
         AND pg_get_indexdef(i.indexrelid) = format('CREATE INDEX %I ON %s USING btree (%s)', idx, r.tabela, cols)
    ) THEN
      EXECUTE format('DROP INDEX IF EXISTS public.%I', idx);
    END IF;
  END LOOP;
END
$volta$;

-- Indices do lote #755 que producao nao tem: a lista acima nao cobria as FKs que as
-- migrations novas trouxeram. Mesmo criterio de forma do la?o anterior, sem exigir
-- que o indice exista: so cai o indice btree simples, sem predicado e nao unico.
DO $volta_lote$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.conname, c.conrelid::regclass AS tabela,
           left(c.conname, 59) || '_idx' AS indice,
           (SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY k.ordem)
              FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ordem)
              JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum) AS colunas
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
     WHERE c.contype = 'f'
       AND t.relnamespace = 'public'::regnamespace
       AND NOT t.relispartition
  LOOP
    IF EXISTS (
      SELECT 1
        FROM pg_index i
        JOIN pg_class ic ON ic.oid = i.indexrelid
        JOIN pg_namespace n ON n.oid = ic.relnamespace
       WHERE i.indrelid = r.tabela::regclass
         AND ic.relname = r.indice
         AND n.nspname = 'public'
         AND i.indisvalid AND i.indisready
         AND i.indpred IS NULL AND i.indexprs IS NULL AND NOT i.indisunique
         AND ic.relkind = 'i'
         AND ic.relname = r.indice
    ) THEN
      EXECUTE format('DROP INDEX IF EXISTS public.%I', r.indice);
    END IF;
  END LOOP;
END
$volta_lote$;
