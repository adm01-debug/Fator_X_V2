CREATE OR REPLACE FUNCTION public.hash_api_key_bcrypt(p_raw_key text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
BEGIN
    RETURN extensions.crypt(encode(sha256(p_raw_key::bytea), 'hex'), extensions.gen_salt('bf', 12));
END; $function$
