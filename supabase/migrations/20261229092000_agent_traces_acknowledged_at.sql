-- D1-C04 do `docs/garimpo/PLANEJADO.csv`: "Marcar como lidas" no sino de
-- notificações só alterava o estado em memória do componente. Ao reabrir, o
-- alerta do banco voltava como não lido e o contador reacendia sozinho.
--
-- `acknowledged_at` é a marca de lida do trace, ao lado de `user_id`, para
-- que a policy existente ("Users can update own traces", USING user_id =
-- auth.uid()) continue valendo.
--
-- Sem índice em `acknowledged_at`: o sino filtra por `level` + `created_at`
-- e o update vai por `id`. Índice que nenhuma consulta usa só encarece escrita.

ALTER TABLE public.agent_traces
  ADD COLUMN IF NOT EXISTS acknowledged_at timestamptz;

COMMENT ON COLUMN public.agent_traces.acknowledged_at IS
  'Instante em que o aviso deste trace foi marcado como lido no sino de notificações.';

-- O front faz select/update de acknowledged_at. GRANT explícito porque a
-- tabela pode ter sido criada por migration anterior ao padrão de privilégios.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables
             WHERE table_schema = 'public' AND table_name = 'agent_traces') THEN
    GRANT SELECT, UPDATE ON public.agent_traces TO authenticated;
  END IF;
END $$;