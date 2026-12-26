CREATE OR REPLACE FUNCTION pg_temp_2.t()
 RETURNS text
 LANGUAGE plpgsql
AS $function$ BEGIN PERFORM public.hash_api_key_bcrypt('nxs_teste'); RETURN 'OK'; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE || ' :: ' || SQLERRM; END $function$
