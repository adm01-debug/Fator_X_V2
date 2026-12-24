CREATE OR REPLACE FUNCTION public.encrypt_secret_value()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
BEGIN
  IF NEW.key_value IS NOT NULL AND NEW.key_value != '' THEN
    NEW.encrypted_value = extensions.pgp_sym_encrypt(
      NEW.key_value,
      current_setting('app.settings.secret_key', true)
    );
  END IF;
  RETURN NEW;
END;
$function$
