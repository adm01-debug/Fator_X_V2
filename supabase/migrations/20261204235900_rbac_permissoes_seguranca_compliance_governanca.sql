-- â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
-- Etapa 122 -- Permissoes de seguranca, compliance, governanca, execucao de codigo
-- e pagamento a criadores.
--
-- Causa: o vocabulario de `permissions` foi seedado em 2026-04 (37 chaves) e o
-- produto cresceu para 153 rotas. As rotas dos grupos de seguranca/compliance/
-- governanca ficaram sob permissoes aproximadas (`settings.write`,
-- `monitoring.audit`, `team.roles`, `tools.write`), o que impede dar a alguem
-- "ver incidente de seguranca" sem dar "ver o audit log do sistema inteiro".
--
-- Medido em producao (qdlnzopxrlsoljcrcmzv) antes desta migration:
--   permissions = 32 linhas (o seed da 20260416180547 venceu; a de 20260405 nao)
--   roles = workspace_admin, agent_editor, editor, operator, auditor, viewer
--   (agent_viewer da matriz original NAO existe; o papel de leitura e `viewer`)
--   idx_permissions_key_unique = UNIQUE (key) WHERE key IS NOT NULL
--
-- Regra de ordem (a)(b)(c) da etapa: esta migration faz (a) seed e (b) matriz na
-- mesma transacao; o codigo (tipo `PermissionKey` + troca das rotas) so entra
-- depois de aplicada, senao a guarda nega para todo papel menos workspace_admin.
-- â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

-- â•â•â• (a) SEED: 7 chaves novas â•â•â•
INSERT INTO public.permissions (key, name, description, module, category, is_system)
VALUES
  ('security.read', 'Ver registro de seguranca', 'Pode visualizar incidentes, riscos, vulnerabilidades e achados de pentest', 'security', 'read', true),
  ('security.write', 'Gerenciar seguranca', 'Pode registrar e alterar incidentes, riscos, politicas e configuracoes de seguranca', 'security', 'write', true),
  ('compliance.read', 'Ver compliance', 'Pode visualizar frameworks, relatorios e evidencias de conformidade', 'compliance', 'read', true),
  ('compliance.manage', 'Gerenciar compliance', 'Pode configurar frameworks e emitir relatorios de conformidade', 'compliance', 'admin', true),
  ('governance.write', 'Gerenciar governanca', 'Pode administrar aprovacoes, papeis e regras de governanca do workspace', 'governance', 'write', true),
  ('code.execute', 'Executar codigo', 'Pode executar codigo, scripts e ferramentas de computador no sandbox', 'code', 'execute', true),
  ('payouts.manage', 'Gerenciar pagamentos a criadores', 'Pode aprovar e liquidar pagamentos do marketplace de agentes', 'payouts', 'admin', true)
-- `idx_permissions_key_unique` e INDICE UNICO PARCIAL (WHERE key IS NOT NULL): o
-- `ON CONFLICT (key)` sem o predicado nao o reconhece e aborta com "no unique or
-- exclusion constraint matching the ON CONFLICT specification". A forma do seed
-- de 2026-04 so passou porque as chaves ainda nao existiam; repetir aqui quebraria.
ON CONFLICT (key) WHERE key IS NOT NULL DO NOTHING;

-- â•â•â• (b) MATRIZ role_permissions â•â•â•
-- `role_permissions` NAO tem indice unico em (role_id, permission_id) -- medido em
-- producao: 87 linhas para 87 pares distintos, e nenhum indice alem das duas FKs.
-- Logo `ON CONFLICT DO NOTHING` (sem alvo) nao protege nada: a mesma migration
-- rodada duas vezes duplicava as 19 linhas da matriz. A guarda e explicita com
-- `NOT EXISTS`, que e idempotente com ou sem constraint.
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p
  ON p.key IN ('security.read', 'security.write', 'compliance.read', 'compliance.manage',
               'governance.write', 'code.execute', 'payouts.manage')
WHERE r.key IN ('workspace_admin', 'agent_editor', 'editor', 'operator', 'auditor', 'viewer', 'agent_viewer')
  AND (
        -- administracao recebe as 7
        r.key = 'workspace_admin'
        -- execucao de codigo no sandbox
     OR (r.key IN ('agent_editor', 'operator') AND p.key = 'code.execute')
        -- leitura de seguranca e de compliance em todo papel; escrita e gestao so no admin
     OR p.key IN ('security.read', 'compliance.read')
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.role_permissions rp
    WHERE rp.role_id = r.id AND rp.permission_id = p.id
  );

-- Fecha a porta para a proxima migration nao repetir o erro: par (role, permissao)
-- passa a ser unico. Verificado em producao antes: 0 duplicatas, 0 nulos.
CREATE UNIQUE INDEX IF NOT EXISTS idx_role_permissions_role_permission_unique
  ON public.role_permissions (role_id, permission_id)
  WHERE role_id IS NOT NULL AND permission_id IS NOT NULL;