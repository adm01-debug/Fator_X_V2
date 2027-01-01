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

-- Tabelas (levam junto indices e comentarios proprios).
DROP TABLE IF EXISTS public.radar_fonte_historico;
DROP TABLE IF EXISTS public.radar_fonte;

COMMIT;
