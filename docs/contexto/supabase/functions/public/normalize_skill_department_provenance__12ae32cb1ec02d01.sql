CREATE OR REPLACE FUNCTION public.normalize_skill_department_provenance()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Sem departamento não existe decisão da qual duvidar: zera a procedência
  -- para que a skill caia na fila "sem departamento", não na de "revisar".
  IF NEW.department IS NULL THEN
    NEW.department_source := 'unknown';
    NEW.department_confidence := 0;
    RETURN NEW;
  END IF;

  -- Curadoria humana é o topo da hierarquia de evidência: confiança plena,
  -- independentemente do que o cliente enviou (um 0.0 acidental reenfileiraria
  -- para revisão uma decisão que já foi tomada por uma pessoa).
  IF NEW.department_source = 'human' THEN
    NEW.department_confidence := 1.0;
    RETURN NEW;
  END IF;

  -- Departamento preenchido sem procedência declarada = alguém escreveu o
  -- rótulo sem dizer quem decidiu. 'import' é o rótulo honesto: rastreável,
  -- de baixa confiança e visível no filtro de origem do painel.
  IF NEW.department_source = 'unknown' THEN
    NEW.department_source := 'import';
  END IF;

  RETURN NEW;
END;
$function$
