-- 1) Versionamento de preços em model_pricing
--
-- AUDITORIA-BACKEND-SENIOR.md secao 3.7: a tabela tinha apenas as colunas de
-- custo, entao quando um provedor reajustava o preco o historico ja gravado
-- passava a ser recalculado com o preco NOVO -- custo de meses anteriores
-- mudava sozinho. effective_from/effective_to dateiam cada faixa de preco.
--
-- effective_to NULL = ainda vigente.

ALTER TABLE public.model_pricing
  ADD COLUMN IF NOT EXISTS effective_from timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS effective_to   timestamptz;

COMMENT ON COLUMN public.model_pricing.effective_from IS
  'Inicio da vigencia desta faixa de preco (inclusive).';
COMMENT ON COLUMN public.model_pricing.effective_to IS
  'Fim da vigencia (exclusivo). NULL = faixa vigente.';

-- Uma linha de pricing so faz sentido se a faixa nao for invertida.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'model_pricing_effective_window_chk'
  ) THEN
    ALTER TABLE public.model_pricing
      ADD CONSTRAINT model_pricing_effective_window_chk
      CHECK (effective_to IS NULL OR effective_to > effective_from);
  END IF;
END $$;

-- Duas faixas abertas para o mesmo model_pattern tornariam o custo ambiguo.
CREATE UNIQUE INDEX IF NOT EXISTS model_pricing_uma_faixa_aberta_key
  ON public.model_pricing (model_pattern)
  WHERE effective_to IS NULL;

CREATE INDEX IF NOT EXISTS model_pricing_vigencia_idx
  ON public.model_pricing (model_pattern, effective_from DESC);
