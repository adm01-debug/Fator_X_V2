CREATE OR REPLACE FUNCTION public.verify_api_key_bcrypt(p_raw_key text, p_stored_hash text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
BEGIN
    RETURN extensions.crypt(encode(sha256(p_raw_key::bytea), 'hex'), p_stored_hash) = p_stored_hash;
EXCEPTION WHEN OTHERS THEN
    RETURN FALSE;
END; $function$
