CREATE OR REPLACE FUNCTION public.hash_api_key_bcrypt(p_raw_key text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    RETURN encode(
        pgcrypto.crypt(
            encode(sha256(p_raw_key::bytea), 'hex'),
            pgcrypto.gen_salt('bf', 12)
        ),
        'hex'
    );
END;
$function$
