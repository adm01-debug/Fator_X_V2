-- L05-008: o audio do podcast (`podcasts/<workspace>/<podcast>.mp3`, bucket
-- knowledge-uploads) era recusado pelo bucket e, mesmo gravado, ninguem o leria:
-- as policies do bucket so abrem a pasta do proprio usuario.

-- Volta: docs/db/voltas/20261228500200_podcast_audio_no_storage.sql
UPDATE storage.buckets
SET allowed_mime_types = array_append(allowed_mime_types, 'audio/mpeg')
WHERE id = 'knowledge-uploads'
  AND allowed_mime_types IS NOT NULL
  AND NOT ('audio/mpeg' = ANY (allowed_mime_types));

DROP POLICY IF EXISTS "Members read workspace podcasts" ON storage.objects;
CREATE POLICY "Members read workspace podcasts" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'knowledge-uploads'
    AND (storage.foldername(name))[1] = 'podcasts'
    AND (storage.foldername(name))[2] IN (
      SELECT w::text FROM public.get_user_workspace_ids((SELECT auth.uid())) AS w
    )
  );

-- Producao ja tem a coluna (criada fora das migrations); banco novo, nao.
ALTER TABLE public.notebook_podcasts ADD COLUMN IF NOT EXISTS user_id uuid;

-- Mesma regra do DELETE de notebook_podcasts em producao (autor ou admin). O caminho e montado
-- a partir da linha, e nao lido de `audio_path`, que o proprio usuario pode editar.
DROP POLICY IF EXISTS "Author or admin delete workspace podcasts" ON storage.objects;
CREATE POLICY "Author or admin delete workspace podcasts" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'knowledge-uploads'
    AND EXISTS (
      SELECT 1 FROM public.notebook_podcasts AS p
      WHERE objects.name = 'podcasts/' || p.workspace_id || '/' || p.id || '.mp3'
        AND (
          p.user_id = (SELECT auth.uid())
          OR public.is_workspace_admin((SELECT auth.uid()), p.workspace_id)
        )
    )
  );
