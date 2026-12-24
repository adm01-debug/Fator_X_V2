CREATE OR REPLACE FUNCTION public.verify_api_key_bcrypt(p_raw_key text, p_stored_hash text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    -- pgcrypto.crypt falha se o hash não estiver no formato bcrypt
    RETURN pgcrypto.crypt_encode(
        encode(sha256(p_raw_key::bytea), 'hex'),
        p_stored_hash
    ) = p_stored_hash;
EXCEPTION WHEN OTHERS THEN
    -- Se não for bcrypt format, retorna false (não vaza informação)
    RETURN FALSE;
END;
$function$
