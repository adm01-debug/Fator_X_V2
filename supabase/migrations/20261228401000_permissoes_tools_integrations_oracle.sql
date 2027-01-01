-- L10-043: tools.read/write, integrations.read/write e oracle.write sao exigidas
-- pelo front (ToolsPage, OraclePage, menu) e nao existiam em public.permissions.
-- Recria as cinco com a matriz do seed original (20260416180547): admin tudo;
-- agent_editor tools.*, oracle.write, integrations.read; operator e auditor so
-- as duas de leitura.

-- Volta: docs/db/voltas/20261228401000_permissoes_tools_integrations_oracle.sql
INSERT INTO public.permissions (key, name, description, module, category, is_system)
VALUES
  ('oracle.write', 'Salvar presets', 'Pode criar e editar presets', 'oracle', 'write', true),
  ('tools.read', 'Ver ferramentas', 'Pode visualizar ferramentas instaladas', 'tools', 'read', true),
  ('tools.write', 'Gerenciar ferramentas', 'Pode instalar/remover ferramentas', 'tools', 'write', true),
  ('integrations.read', 'Ver integrações', 'Pode visualizar integrações', 'integrations', 'read', true),
  ('integrations.write', 'Gerenciar integrações', 'Pode configurar integrações', 'integrations', 'write', true)
ON CONFLICT (key) WHERE key IS NOT NULL DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles AS r
JOIN public.permissions AS p
  ON p.key IN ('oracle.write', 'tools.read', 'tools.write', 'integrations.read', 'integrations.write')
WHERE (
        r.key = 'workspace_admin'
     OR (r.key = 'agent_editor' AND p.key IN ('oracle.write', 'tools.read', 'tools.write', 'integrations.read'))
     OR (r.key IN ('operator', 'auditor') AND p.key IN ('tools.read', 'integrations.read'))
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.role_permissions AS rp
    WHERE rp.role_id = r.id AND rp.permission_id = p.id
  );
