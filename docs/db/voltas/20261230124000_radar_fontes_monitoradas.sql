-- Volta de 20261230124000_radar_fontes_monitoradas.sql (radar de concorrentes).
-- Fica fora de supabase/migrations de proposito: desfazer nunca entra na pasta que o fluxo aplica.
-- Devolve o banco ao estado anterior: nao existem radar_fonte, radar_fonte_historico nem as funcoes
-- radar_administra(), radar_fontes_listar(), radar_fonte_salvar(), radar_fonte_mudar_estado(),
-- radar_fonte_historico_listar(), radar_fonte_trava() ou os gatilhos/policies que a migration criou.
-- Nao apaga dado de outro dono: as duas tabelas sao exclusivas desta migration e ainda nao tem uso
-- por agendador (a propria migration deixa o agendador para depois).

BEGIN;

-- Gatilhos primeiro (referenciam radar_fonte_trava()).
DROP TRIGGER IF EXISTS radar_fonte_historico_sem_truncate ON public.radar_fonte_historico;
DROP TRIGGER IF EXISTS radar_fonte_historico_so_acrescimo ON public.radar_fonte_historico;
DROP TRIGGER IF EXISTS radar_fonte_sem_truncate ON public.radar_fonte;
DROP TRIGGER IF EXISTS radar_fonte_sem_delete ON public.radar_fonte;

-- Policies.
DROP POLICY IF EXISTS radar_fonte_historico_leitura ON public.radar_fonte_historico;
DROP POLICY IF EXISTS radar_fonte_leitura ON public.radar_fonte;

-- Funcoes, na mesma ordem inversa em que foram criadas (as de leitura/escrita usam radar_administra()).
DROP FUNCTION IF EXISTS public.radar_fonte_mudar_estado(uuid, text);
DROP FUNCTION IF EXISTS public.radar_fonte_salvar(uuid, jsonb);
DROP FUNCTION IF EXISTS public.radar_fonte_historico_listar(uuid);
DROP FUNCTION IF EXISTS public.radar_fontes_listar();
DROP FUNCTION IF EXISTS public.radar_fonte_trava();
DROP FUNCTION IF EXISTS public.radar_administra();

-- Tabelas (levam junto indices e comentarios proprios). Recusa se houver dado: os gatilhos
-- contra DELETE e TRUNCATE nao param DROP TABLE, e apagar fonte cadastrada a mao e historico
-- seria perda silenciosa. Historico primeiro, sem CASCADE.
DO $g$
BEGIN
  IF to_regclass('public.radar_fonte_historico') IS NOT NULL THEN
    LOCK TABLE public.radar_fonte_historico IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM public.radar_fonte_historico) THEN
      RAISE EXCEPTION 'desfazer recusado: radar_fonte_historico tem dado';
    END IF;
    DROP TABLE public.radar_fonte_historico;
  END IF;
  IF to_regclass('public.radar_fonte') IS NOT NULL THEN
    LOCK TABLE public.radar_fonte IN ACCESS EXCLUSIVE MODE;
    IF EXISTS (SELECT 1 FROM public.radar_fonte) THEN
      RAISE EXCEPTION 'desfazer recusado: radar_fonte tem dado';
    END IF;
    DROP TABLE public.radar_fonte;
  END IF;
END
$g$;

COMMIT;
