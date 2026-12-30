-- E766 — leitura de parâmetro de IA só para papel, nunca para o visitante.
--
-- A 20261229181100 criou `ia_parametro_vigente(text)` e `ia_parametro_cargos()` sem tirar o
-- EXECUTE que o Postgres dá a PUBLIC na criação. A 20261230010050 fechou a leitura direta das
-- tabelas, mas as funções que fazem a leitura por papel continuaram abertas a `anon`:
-- medido em produção, a ACL das duas é `=X/postgres | ... | authenticated=X/postgres`.
--
-- Aqui o EXECUTE é retirado de PUBLIC e de `anon`, e dado só a `authenticated` e `service_role`.
-- Não há mudança de comportamento para quem está logado.

-- leitura restrita intencional: public.ia_parametro_vigente e public.ia_parametro_cargos
-- tiram o direito de ANÔNIMO executar de propósito. A perda é o conserto: quem chamava sem
-- login não tem papel de gestor e não deve ver parâmetro de IA. Usuário logado mantém tudo.

REVOKE ALL ON FUNCTION public.ia_parametro_vigente(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ia_parametro_cargos() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.ia_parametro_vigente(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ia_parametro_cargos() TO authenticated, service_role;

COMMENT ON FUNCTION public.ia_parametro_vigente(text) IS
  'E766: valor que vale hoje para a chave. NULL quando os parâmetros estão desligados ou só há sugestão do plano. SECURITY DEFINER; sem EXECUTE para anon nem para PUBLIC.';
COMMENT ON FUNCTION public.ia_parametro_cargos() IS
  'E766: cargos vigentes da IA. SECURITY DEFINER; sem EXECUTE para anon nem para PUBLIC.';