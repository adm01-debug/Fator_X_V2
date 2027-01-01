# 10 · ACESSO E SEGURANÇA — quem pode o quê

> Gerado automaticamente por AI Context Sync v1.3.2 · commit `5ed34152b4` · branch `main` · 2027-01-01 13:29 UTC
> Não edite à mão — regras humanas vão em `manual/`.

## Perfis / roles identificados

`admin`, `assistant`, `combobox`, `listbox`, `menuitem`, `option`, `owner`, `searchbox`, `system`, `textbox`, `turn`, `user`, `workspace_admin`

- Tabelas de perfil/permissão: `user_roles`, `workspace_members`, `roles`, `permissions`, `role_permissions`, `agent_permissions`, `workspace_member_emails`, `workspace_members_directory`, `workspace_members_public`, `workspace_members_safe`
- Colunas de perfil: `user_roles.role` (string | null), `workspace_members.role` (TEXT DEFAULT 'editor'), `workflow_steps.role` (TEXT DEFAULT 'executor'), `chat_messages.role` (TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system'))), `ia_credito_papel.papel` (text NOT NULL CHECK (papel IN ('gestor_ti', 'gestor_venda'))), `ia_credito_acerto_de_venda.papel` (text NOT NULL CHECK (papel IN ('closer', 'sdr'))), `workspace_members_directory.role` (string | null), `workspace_members_public.role` (string | null), `workspace_members_safe.role` (string | null)
- Claims do JWT usados em políticas/funções: `aal`
- Funções usadas dentro de políticas RLS (a regra real está no corpo delas — veja `06`): `get_user_workspace_ids`, `ia_credito_ve_painel`, `is_platform_admin`, `is_workspace_admin`

## Matriz tabela × operação → quem pode (derivada das políticas RLS)

| Tabela | RLS | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|---|
| `_audit_rls_automation` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `_audit_security_definer` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `access_blocked_log` | enabled | authenticated: (workspace_id IS NOT NULL AND public.is_workspace_admin(auth.uid(), workspace_id)) OR (workspace_id IS NULL AND EXISTS ( SELE | — | — | — |
| `account_lockouts` | enabled | public: current_setting('request.jwt.claim.role', true) = 'service_role' OR EXISTS ( SELECT 1 FROM public.user_roles WHERE user_id = auth.ui | public: current_setting('request.jwt.claim.role', true) = 'service_role' | — | public: current_setting('request.jwt.claim.role', true) = 'service_role' OR EXISTS ( SELECT 1 FROM public.user_roles WHERE user_id = auth.ui |
| `agent_configs` | enabled | — | — | — | — |
| `agent_daily_metrics` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `agent_eval_datasets` | enabled | authenticated: workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) AND created_by = auth.uid() | authenticated: created_by = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id) | authenticated: created_by = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id) |
| `agent_eval_results` | enabled | authenticated: run_id IN (SELECT id FROM public.agent_eval_runs WHERE workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) | authenticated: run_id IN (SELECT id FROM public.agent_eval_runs WHERE workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) | — | — |
| `agent_eval_runs` | enabled | authenticated: workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) AND created_by = auth.uid() | authenticated: workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) | authenticated: created_by = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id) |
| `agent_experiment_runs` | enabled | authenticated: experiment_id IN ( SELECT id FROM public.agent_experiments WHERE workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))  | authenticated: experiment_id IN ( SELECT id FROM public.agent_experiments WHERE workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))  | — | authenticated: experiment_id IN ( SELECT id FROM public.agent_experiments WHERE workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))  |
| `agent_experiments` | enabled | authenticated: workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) AND created_by = auth.uid() | authenticated: created_by = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id) | authenticated: is_workspace_admin(auth.uid(), workspace_id) OR created_by = auth.uid() |
| `agent_graphs` | enabled | authenticated: workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) AND created_by = auth.uid() | authenticated: workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) | authenticated: created_by = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id) |
| `agent_installed_skills` | enabled | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() ) OR current_setting('request.jwt.cla | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'membe | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'membe | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c |
| `agent_memories` | enabled | authenticated: user_id = auth.uid() OR workspace_id IN (SELECT id FROM public.workspaces WHERE owner_id = auth.uid())<br>authenticated: workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid())<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: user_id = auth.uid() OR workspace_id IN (SELECT id FROM public.workspaces WHERE owner_id = auth.uid())<br>authenticated: workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid())<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: user_id = auth.uid() OR workspace_id IN (SELECT id FROM public.workspaces WHERE owner_id = auth.uid())<br>authenticated: workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid())<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: user_id = auth.uid() OR workspace_id IN (SELECT id FROM public.workspaces WHERE owner_id = auth.uid())<br>authenticated: workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid())<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) |
| `agent_memories_v` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `agent_memories_v2` | enabled | authenticated: true<br>public: EXISTS (SELECT 1 FROM public.agents a JOIN public.workspace_members m ON m.workspace_id = a.workspace_id WHERE a.id = agent_memories<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() ) OR workspace_id IS NULL OR current_ | public: (workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() ) AND workspace_id IS NOT NULL) OR w | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() ) OR workspace_id IS NULL OR current_ | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR w |
| `agent_permissions` | enabled | public: user_id = auth.uid()<br>public: auth.role() = 'service_role' | public: auth.role() = 'service_role' | public: auth.role() = 'service_role' | public: auth.role() = 'service_role' |
| `agent_routing_config` | enabled | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() )<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() )<br>authenticated: public.is_workspace_admin(auth.uid(), workspace_id)<br>service_role: true | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() )<br>service_role: true | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() )<br>service_role: true | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() )<br>service_role: true |
| `agent_sandbox_configs` | enabled | authenticated: EXISTS ( SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = agent_sandbox_configs.workspace_id AND wm.user_id <br>authenticated: public.is_workspace_admin((SELECT auth.uid()), workspace_id) | authenticated: public.is_workspace_admin((SELECT auth.uid()), workspace_id) | authenticated: public.is_workspace_admin((SELECT auth.uid()), workspace_id) | authenticated: public.is_workspace_admin((SELECT auth.uid()), workspace_id) |
| `agent_skills` | enabled | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() ) OR current_setting('request.jwt.cla | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'membe | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'membe | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c |
| `agent_templates` | enabled | authenticated: is_public = true OR created_by = auth.uid() | authenticated: ((created_by = ( SELECT auth.uid() AS uid)) AND ((workspace_id IS NULL) OR (workspace_id IN ( SELECT public.get_user_workspac | authenticated: (created_by = ( SELECT auth.uid() AS uid)) | — |
| `agent_traces` | enabled | public: auth.uid() = user_id<br>authenticated: EXISTS ( SELECT 1 FROM public.agents a WHERE a.id = agent_traces.agent_id AND a.user_id = (SELECT auth.uid()) )<br>authenticated: EXISTS ( SELECT 1 FROM public.agents a WHERE a.id = agent_traces.agent_id AND public.is_workspace_admin((SELECT auth.uid()),  | authenticated: EXISTS ( SELECT 1 FROM public.agents a WHERE a.id = agent_traces.agent_id AND a.user_id = (SELECT auth.uid()) ) | — | — |
| `agent_traces_v` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `agent_traces_v2` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `agent_usage` | enabled | authenticated: user_id = auth.uid()<br>authenticated: user_id = (SELECT auth.uid())<br>authenticated: EXISTS ( SELECT 1 FROM public.agents a WHERE a.id = agent_usage.agent_id AND public.is_workspace_admin((SELECT auth.uid()), a | authenticated: user_id = auth.uid()<br>authenticated: user_id = (SELECT auth.uid()) | authenticated: user_id = auth.uid() | authenticated: user_id = auth.uid() |
| `agent_versions` | enabled | authenticated: agent_id IN (SELECT id FROM public.agents WHERE user_id = auth.uid())<br>authenticated: agent_id IN (SELECT id FROM public.agents WHERE user_id = auth.uid()) | authenticated: agent_id IN (SELECT id FROM public.agents WHERE user_id = auth.uid())<br>authenticated: agent_id IN (SELECT id FROM public.agents WHERE user_id = auth.uid()) | authenticated: agent_id IN (SELECT id FROM public.agents WHERE user_id = auth.uid()) | authenticated: agent_id IN (SELECT id FROM public.agents WHERE user_id = auth.uid()) |
| `agent_workflow_runs` | enabled | authenticated: workflow_id IN ( SELECT id FROM public.agent_workflows WHERE workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid() | authenticated: created_by = auth.uid() | authenticated: workflow_id IN ( SELECT id FROM public.agent_workflows WHERE workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid() | — |
| `agent_workflows` | enabled | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) AND created_by = auth.uid() | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) |
| `agents` | não encontrado | authenticated: user_id = (SELECT auth.uid()) OR ( is_template = true AND workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid())) | authenticated: user_id = auth.uid() | authenticated: user_id = auth.uid() | authenticated: user_id = auth.uid() |
| `alert_rules` | enabled | authenticated: workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid()) | authenticated: workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid()) | authenticated: workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid()) | authenticated: workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid()) |
| `alerts` | enabled | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) |
| `api_keys` | enabled | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() )<br>authenticated: auth.uid() = user_id<br>public: auth.uid() = user_id | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() )<br>authenticated: auth.uid() = user_id | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() )<br>authenticated: auth.uid() = user_id | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() )<br>authenticated: auth.uid() = user_id |
| `asset_audits` | enabled | public: asset_id IN (SELECT id FROM public.assets WHERE workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))) | public: asset_id IN (SELECT id FROM public.assets WHERE public.is_workspace_admin(auth.uid(), workspace_id)) | — | — |
| `assets` | enabled | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) OR owner_id = auth.uid() | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: owner_id = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: owner_id = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) |
| `audit_events` | enabled | public: EXISTS ( SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND workspace_id = audit_events.workspace_id AND role_key = 'wor<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) OR user_id = auth.uid() | public: auth.role() = 'authenticated' OR auth.role() = 'service_role'<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) OR user_id = auth.uid() | authenticated: user_id = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) | authenticated: user_id = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) |
| `audit_log` | enabled | authenticated: auth.uid() = user_id<br>public: EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role_key IN ('workspace_admin','platform_admin'))<br>public: ( workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) ) <br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) OR user_id = auth.uid() | authenticated: true<br>authenticated: false<br>public: current_setting('request.jwt.claim.role', true) = 'service_role' | authenticated: false | authenticated: false |
| `audit_log_old` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `audit_log_safe` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `audit_log_v` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `audit_log_v2` | enabled | authenticated: public.is_workspace_admin((SELECT auth.uid()), workspace_id)<br>public: (auth.uid() IN ( SELECT user_roles.user_id FROM public.user_roles WHERE (user_roles.role_key = 'admin'::text))) | authenticated: public.is_workspace_admin((SELECT auth.uid()), workspace_id) | authenticated: public.is_workspace_admin((SELECT auth.uid()), workspace_id) | authenticated: public.is_workspace_admin((SELECT auth.uid()), workspace_id) |
| `audit_log_v2_2026_09` | não encontrado | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) |
| `audit_log_v2_2026_10` | não encontrado | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) |
| `audit_log_v2_2026_11` | não encontrado | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) |
| `audit_log_v2_2026_12` | não encontrado | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) |
| `audit_log_v2_2027_01` | não encontrado | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) |
| `audit_log_v2_2027_02` | não encontrado | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) |
| `audit_log_v2_2027_03` | não encontrado | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) |
| `audit_log_v2_2027_04` | não encontrado | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) |
| `audit_log_v2_2027_05` | não encontrado | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) |
| `audit_log_v2_2027_06` | não encontrado | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) |
| `audit_log_v2_2027_07` | não encontrado | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) |
| `audit_log_v2_2027_08` | não encontrado | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) |
| `audit_log_v2_2027_09` | não encontrado | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) |
| `audit_log_v2_2027_10` | não encontrado | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) |
| `audit_log_v2_2027_11` | não encontrado | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) |
| `audit_log_v2_2027_12` | não encontrado | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) | authenticated: public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id) |
| `auth_attempts` | enabled | public: EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role_key = 'platform_admin') | public: auth.role() = 'authenticated' OR auth.role() = 'service_role' | — | — |
| `automation_logs` | enabled | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | — | — | — |
| `automation_rules` | enabled | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) AND created_by = auth.uid() | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) |
| `automation_templates` | enabled | public: workspace_id IS NULL OR workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid())<br>public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role' | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role' | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role' | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role' |
| `batch_jobs` | enabled | public: auth.uid() IS NOT NULL | public: auth.uid() IS NOT NULL | public: auth.uid() IS NOT NULL | public: auth.uid() IS NOT NULL |
| `bcp_test_runs` | enabled | public: system_id IN (SELECT id FROM public.business_systems WHERE workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))) | public: executed_by = auth.uid() AND system_id IN (SELECT id FROM public.business_systems WHERE public.is_workspace_admin(auth.uid(), worksp | — | — |
| `bitrix` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `bitrix24_webhook_events` | enabled | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() )<br>authenticated: EXISTS ( SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = bitrix24_webhook_events.workspace_id AND wm.user_i<br>service_role: true | public: true<br>service_role: true | service_role: true | service_role: true |
| `browser_sessions` | enabled | public: auth.uid() = user_id OR workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | public: auth.uid() = user_id | public: auth.uid() = user_id | public: auth.uid() = user_id |
| `budget_events` | enabled | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | — | — | — |
| `budgets` | enabled | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) |
| `business_systems` | enabled | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) OR owner_id = auth.uid() | public: public.is_workspace_admin(auth.uid(), workspace_id) AND created_by = auth.uid()<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: owner_id = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: owner_id = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) |
| `change_approvals` | enabled | public: EXISTS ( SELECT 1 FROM public.change_requests cr WHERE cr.id = change_id AND cr.workspace_id IN (SELECT public.get_user_workspace_id | public: approver_id = auth.uid() AND EXISTS ( SELECT 1 FROM public.change_requests cr WHERE cr.id = change_id AND public.is_workspace_admin( | — | — |
| `change_requests` | enabled | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) OR requested_by = auth.uid() | public: requested_by = auth.uid() AND workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | public: public.is_workspace_admin(auth.uid(), workspace_id) OR (requested_by = auth.uid() AND workspace_id IN (SELECT public.get_user_worksp<br>authenticated: requested_by = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: requested_by = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) |
| `chaos_experiments` | enabled | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | public: public.is_workspace_admin(auth.uid(), workspace_id) AND created_by = auth.uid() | public: public.is_workspace_admin(auth.uid(), workspace_id) | public: public.is_workspace_admin(auth.uid(), workspace_id) |
| `chat_messages` | enabled | authenticated: EXISTS ( SELECT 1 FROM public.chat_threads t WHERE t.id = chat_messages.thread_id AND t.user_id = (SELECT auth.uid()) ) | authenticated: EXISTS ( SELECT 1 FROM public.chat_threads t WHERE t.id = chat_messages.thread_id AND t.user_id = (SELECT auth.uid()) ) | authenticated: EXISTS ( SELECT 1 FROM public.chat_threads t WHERE t.id = chat_messages.thread_id AND t.user_id = (SELECT auth.uid()) ) | authenticated: EXISTS ( SELECT 1 FROM public.chat_threads t WHERE t.id = chat_messages.thread_id AND t.user_id = (SELECT auth.uid()) ) |
| `chat_threads` | enabled | authenticated: user_id = (SELECT auth.uid()) | authenticated: user_id = (SELECT auth.uid()) | authenticated: user_id = (SELECT auth.uid()) | authenticated: user_id = (SELECT auth.uid()) |
| `chunks` | enabled | authenticated: document_id IN (SELECT doc.id FROM documents doc WHERE doc.collection_id IN (SELECT col.id FROM collections col WHERE col.kno | authenticated: document_id IN (SELECT doc.id FROM documents doc WHERE doc.collection_id IN (SELECT col.id FROM collections col WHERE col.kno | authenticated: document_id IN (SELECT doc.id FROM documents doc WHERE doc.collection_id IN (SELECT col.id FROM collections col WHERE col.kno | authenticated: document_id IN (SELECT doc.id FROM documents doc WHERE doc.collection_id IN (SELECT col.id FROM collections col WHERE col.kno |
| `citation_telemetry` | enabled | authenticated: user_id = auth.uid() | authenticated: user_id = auth.uid() | authenticated: user_id = auth.uid() | — |
| `code_executions` | enabled | public: auth.uid() = user_id | public: auth.uid() = user_id | — | public: auth.uid() = user_id |
| `collections` | enabled | authenticated: knowledge_base_id IN (SELECT kb.id FROM knowledge_bases kb WHERE kb.workspace_id IN (SELECT public.get_user_workspace_ids(aut<br>authenticated: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid()) | authenticated: knowledge_base_id IN (SELECT kb.id FROM knowledge_bases kb WHERE kb.workspace_id IN (SELECT public.get_user_workspace_ids(aut<br>authenticated: workspace_id IS NULL OR workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid()) | authenticated: knowledge_base_id IN (SELECT kb.id FROM knowledge_bases kb WHERE kb.workspace_id IN (SELECT public.get_user_workspace_ids(aut<br>authenticated: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid()) | authenticated: knowledge_base_id IN (SELECT kb.id FROM knowledge_bases kb WHERE kb.workspace_id IN (SELECT public.get_user_workspace_ids(aut<br>authenticated: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid()) |
| `compliance_controls` | enabled | authenticated: true | — | — | — |
| `compliance_evidence` | enabled | authenticated: EXISTS ( SELECT 1 FROM public.compliance_reports r JOIN public.workspace_members wm ON wm.workspace_id = r.workspace_id WHERE<br>authenticated: EXISTS ( SELECT 1 FROM public.compliance_reports r WHERE r.id = compliance_evidence.report_id AND public.is_workspace_admin(a | authenticated: EXISTS ( SELECT 1 FROM public.compliance_reports r WHERE r.id = compliance_evidence.report_id AND public.is_workspace_admin(a | authenticated: EXISTS ( SELECT 1 FROM public.compliance_reports r WHERE r.id = compliance_evidence.report_id AND public.is_workspace_admin(a | authenticated: EXISTS ( SELECT 1 FROM public.compliance_reports r WHERE r.id = compliance_evidence.report_id AND public.is_workspace_admin(a |
| `compliance_frameworks` | enabled | authenticated: true | — | — | — |
| `compliance_reports` | enabled | authenticated: EXISTS ( SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = compliance_reports.workspace_id AND wm.user_id = a | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) |
| `connector_instances` | enabled | public: auth.uid() IS NOT NULL | public: auth.uid() IS NOT NULL | public: auth.uid() IS NOT NULL | public: auth.uid() IS NOT NULL |
| `connector_registry` | enabled | public: TRUE<br>public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role' | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role' | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role' | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role' |
| `consent_records` | enabled | authenticated: user_id = auth.uid()<br>authenticated: auth.uid() = user_id | authenticated: user_id = auth.uid()<br>authenticated: auth.uid() = user_id | authenticated: user_id = auth.uid()<br>authenticated: auth.uid() = user_id | authenticated: user_id = auth.uid() |
| `cost_alerts` | enabled | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | — | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | — |
| `cost_baselines` | enabled | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | — | — | — |
| `creator_payouts` | enabled | authenticated: creator_id = auth.uid() | — | — | — |
| `credential_audit_logs` | enabled | public: workspace_id IN ( SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid() AND wm.role IN ('owner', 'ad<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() )<br>public: current_setting('request.jwt.claim.role', true) = 'service_role' | public: workspace_id IN ( SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid() AND wm.role IN ('owner', 'ad<br>public: current_setting('request.jwt.claim.role', true) = 'service_role' | public: workspace_id IN ( SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid() AND wm.role IN ('owner', 'ad<br>public: current_setting('request.jwt.claim.role', true) = 'service_role' | public: workspace_id IN ( SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid() AND wm.role IN ('owner', 'ad<br>public: current_setting('request.jwt.claim.role', true) = 'service_role' |
| `credential_vault` | enabled | public: workspace_id IN ( SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid() AND wm.role IN ('owner', 'ad<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() )<br>public: current_setting('request.jwt.claim.role', true) = 'service_role' | public: workspace_id IN ( SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid() AND wm.role IN ('owner', 'ad<br>public: current_setting('request.jwt.claim.role', true) = 'service_role' | public: workspace_id IN ( SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid() AND wm.role IN ('owner', 'ad<br>public: current_setting('request.jwt.claim.role', true) = 'service_role' | public: workspace_id IN ( SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid() AND wm.role IN ('owner', 'ad<br>public: current_setting('request.jwt.claim.role', true) = 'service_role' |
| `crm_activities` | enabled | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) |
| `crm_cadence_enrollments` | enabled | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid()))) |
| `crm_cadence_runs` | enabled | authenticated: (workspace_id IS NOT NULL AND workspace_id IN ( SELECT public.get_user_workspace_ids((SELECT auth.uid())) )) OR (workspace_id | — | — | — |
| `crm_cadence_steps` | enabled | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid()))) |
| `crm_cadences` | enabled | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids((SELECT auth.uid()))) |
| `crm_companies` | enabled | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) |
| `crm_contacts` | enabled | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) |
| `crm_deals` | enabled | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) |
| `crm_events` | enabled | authenticated: EXISTS ( SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = crm_events.workspace_id AND wm.user_id = auth.uid(<br>service_role: true | service_role: true | service_role: true | service_role: true |
| `crm_icp_profiles` | enabled | authenticated: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = (SELECT auth.uid())) | authenticated: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = (SELECT auth.uid())) | authenticated: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = (SELECT auth.uid())) | authenticated: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = (SELECT auth.uid())) |
| `crm_pipelines` | enabled | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) |
| `crm_stages` | enabled | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) | authenticated: workspace_id IN (SELECT get_user_workspace_ids((SELECT auth.uid()))) |
| `cron_schedule_executions` | enabled | public: auth.uid() IS NOT NULL<br>service_role: true | public: auth.uid() IS NOT NULL<br>service_role: true | public: auth.uid() IS NOT NULL<br>service_role: true | public: auth.uid() IS NOT NULL<br>service_role: true |
| `cron_schedules` | enabled | public: auth.uid() IS NOT NULL<br>service_role: true | public: auth.uid() IS NOT NULL<br>service_role: true | public: auth.uid() IS NOT NULL<br>service_role: true | public: auth.uid() IS NOT NULL<br>service_role: true |
| `data_breach_log` | enabled | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c | service_role: TRUE | — | — |
| `data_deletion_requests` | enabled | authenticated: user_id = auth.uid()<br>authenticated: auth.uid() = user_id | authenticated: user_id = auth.uid()<br>authenticated: auth.uid() = user_id | authenticated: user_id = auth.uid()<br>authenticated: false | authenticated: user_id = auth.uid()<br>authenticated: false |
| `data_processing_register` | enabled | public: TRUE<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c |
| `data_retention_policies` | enabled | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() ) OR current_setting('request.jwt.cla<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c |
| `data_subject_requests` | enabled | public: user_id = auth.uid()<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c | public: user_id = auth.uid()<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c<br>public: is_workspace_admin(auth.uid(), workspace_id) OR (workspace_id IS NULL AND user_id = auth.uid()) | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c<br>public: (user_id = auth.uid() AND status IN ('received', 'processing')) OR is_workspace_admin(auth.uid(), workspace_id) |
| `datahub_sync_state` | enabled | authenticated: true | — | — | — |
| `dead_letter_queue` | enabled | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role' | public: current_setting('request.jwt.claim.role', true) = 'service_role' | public: current_setting('request.jwt.claim.role', true) = 'service_role' | public: current_setting('request.jwt.claim.role', true) = 'service_role' |
| `deploy_connections` | enabled | authenticated: workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT workspaces.id FROM workspaces WHERE workspaces.owner_id = auth.uid()) | authenticated: workspace_id IN (SELECT workspaces.id FROM workspaces WHERE workspaces.owner_id = auth.uid()) | authenticated: workspace_id IN (SELECT workspaces.id FROM workspaces WHERE workspaces.owner_id = auth.uid()) |
| `document_ingestion_events` | enabled | authenticated: user_id = auth.uid() | — | — | — |
| `document_ingestions` | enabled | authenticated: user_id = auth.uid() | authenticated: user_id = auth.uid() | authenticated: user_id = auth.uid() | authenticated: user_id = auth.uid() |
| `documents` | enabled | authenticated: collection_id IN (SELECT col.id FROM collections col WHERE col.knowledge_base_id IN (SELECT kb.id FROM knowledge_bases kb WHE | authenticated: collection_id IN (SELECT col.id FROM collections col WHERE col.knowledge_base_id IN (SELECT kb.id FROM knowledge_bases kb WHE | authenticated: collection_id IN (SELECT col.id FROM collections col WHERE col.knowledge_base_id IN (SELECT kb.id FROM knowledge_bases kb WHE | authenticated: collection_id IN (SELECT col.id FROM collections col WHERE col.knowledge_base_id IN (SELECT kb.id FROM knowledge_bases kb WHE |
| `dr_drills` | enabled | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) AND created_by = auth.uid() | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) |
| `dr_restore_logs` | enabled | authenticated: drill_id IN (SELECT id FROM public.dr_drills WHERE workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))) | — | — | — |
| `dr_snapshots` | enabled | authenticated: drill_id IN (SELECT id FROM public.dr_drills WHERE workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))) | — | — | — |
| `edge_function_slo` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `edge_invocations` | enabled | authenticated: user_id = (SELECT auth.uid()) | — | — | — |
| `entity_resolution_logs` | enabled | authenticated: true<br>authenticated: EXISTS ( SELECT 1 FROM public.knowledge_entities ke JOIN public.workspace_members wm ON wm.workspace_id = ke.workspace_id WHE<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() ) OR current_setting('request.jwt.cla | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() ) OR current_setting('request.jwt.cla | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() ) OR current_setting('request.jwt.cla | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() ) OR current_setting('request.jwt.cla |
| `environments` | enabled | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) |
| `eval_runs` | enabled | authenticated: EXISTS ( SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = eval_runs.workspace_id AND wm.user_id = auth.uid()<br>service_role: true | service_role: true | service_role: true | service_role: true |
| `evaluation_datasets` | enabled | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) |
| `evaluation_runs` | enabled | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) |
| `evento_destino` | enabled | — | — | — | — |
| `evento_entrega` | enabled | — | — | — | — |
| `evento_inbox` | enabled | — | — | — | — |
| `evento_outbox` | enabled | — | — | — | — |
| `execution_history` | enabled | public: auth.uid() IS NOT NULL | public: auth.uid() IS NOT NULL | public: auth.uid() IS NOT NULL | public: auth.uid() IS NOT NULL |
| `finetune_jobs` | enabled | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid()) | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid()) | public: user_id = auth.uid() | — |
| `forensic_snapshots` | enabled | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | — | — | — |
| `forum_posts` | enabled | public: ( thread_id IN ( SELECT ft.id FROM public.forum_threads ft JOIN public.help_centers hc ON ft.help_center_id = hc.id WHERE ft.is_publ<br>anon, authenticated: is_published = true AND EXISTS ( SELECT 1 FROM public.forum_threads t JOIN public.help_centers hc ON hc.id = t.help_cen | public: ( thread_id IN ( SELECT ft.id FROM public.forum_threads ft JOIN public.help_centers hc ON ft.help_center_id = hc.id JOIN public.work | public: author_id = auth.uid() OR current_setting('request.jwt.claim.role', true) = 'service_role' | public: author_id = auth.uid() OR current_setting('request.jwt.claim.role', true) = 'service_role' |
| `forum_posts_public` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `forum_posts_safe` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `forum_threads` | enabled | public: ( is_published = true AND help_center_id IN ( SELECT id FROM public.help_centers WHERE is_published = true ) ) OR ( help_center_id I<br>anon, authenticated: is_published = true AND help_center_id IN ( SELECT hc.id FROM public.help_centers hc WHERE hc.is_published = true ) | public: ( help_center_id IN ( SELECT hc.id FROM public.help_centers hc JOIN public.workspace_members wm ON wm.workspace_id = hc.workspace_id | public: ( author_id = auth.uid() ) OR ( help_center_id IN ( SELECT hc.id FROM public.help_centers hc JOIN public.workspace_members wm ON wm. | public: help_center_id IN ( SELECT hc.id FROM public.help_centers hc JOIN public.workspace_members wm ON wm.workspace_id = hc.workspace_id W |
| `forum_threads_public` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `forum_threads_safe` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `freeze_windows` | enabled | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))<br>public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) OR created_by = auth.uid() | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: created_by = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: created_by = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) |
| `game_day_events` | enabled | authenticated: game_day_id IN ( SELECT id FROM public.game_days WHERE workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) ) | authenticated: actor_id = auth.uid() AND game_day_id IN ( SELECT id FROM public.game_days WHERE status = 'running' AND (facilitator_id = aut | — | — |
| `game_day_scorecards` | enabled | authenticated: game_day_id IN ( SELECT id FROM public.game_days WHERE workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) ) | authenticated: created_by = auth.uid() AND game_day_id IN ( SELECT id FROM public.game_days WHERE facilitator_id = auth.uid() OR public.is_w | — | — |
| `game_days` | enabled | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) AND facilitator_id = auth.uid() | authenticated: facilitator_id = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) |
| `geo_allowed_countries` | enabled | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) |
| `graph_executions` | enabled | authenticated: auth.uid() = user_id OR (workspace_id IS NOT NULL AND workspace_id IN (SELECT get_user_workspace_ids(auth.uid()))) | authenticated: auth.uid() = user_id | authenticated: auth.uid() = user_id | authenticated: auth.uid() = user_id |
| `guardrail_policies` | enabled | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) |
| `help_centers` | enabled | public: is_published = true<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() ) OR is_published = true OR current_s<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c |
| `hf_config` | enabled | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid())<br>public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role = 'admin') | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role = 'admin') | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role = 'admin') | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role = 'admin') |
| `ia_credito_acerto_de_venda` | enabled | authenticated: (SELECT public.ia_credito_ve_painel()) | — | — | — |
| `ia_credito_colaborador` | enabled | authenticated: user_id = auth.uid()<br>authenticated: (SELECT public.ia_credito_ve_painel()) | — | — | — |
| `ia_credito_evento_processado` | enabled | authenticated: false | — | — | — |
| `ia_credito_lancamento` | enabled | authenticated: EXISTS ( SELECT 1 FROM public.ia_credito_colaborador c WHERE c.dp_colaborador_id = ia_credito_lancamento.dp_colaborador_id AN<br>authenticated: (SELECT public.ia_credito_ve_painel()) | — | — | — |
| `ia_credito_papel` | enabled | authenticated: user_id = (SELECT auth.uid()) OR (SELECT public.ia_credito_ve_painel()) | — | — | — |
| `ia_credito_pedido_extra` | enabled | authenticated: EXISTS ( SELECT 1 FROM public.ia_credito_colaborador c WHERE c.dp_colaborador_id = ia_credito_pedido_extra.dp_colaborador_id <br>authenticated: (SELECT public.ia_credito_ve_painel()) | — | — | — |
| `ia_credito_regra` | enabled | authenticated: (SELECT public.ia_credito_ve_painel()) | — | — | — |
| `idempotency_keys` | enabled | public: auth.role() = 'service_role' | public: auth.role() = 'service_role' | public: auth.role() = 'service_role' | public: auth.role() = 'service_role' |
| `incident_playbooks` | enabled | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | public: public.is_workspace_admin(auth.uid(), workspace_id) AND created_by = auth.uid() | public: public.is_workspace_admin(auth.uid(), workspace_id) | public: public.is_workspace_admin(auth.uid(), workspace_id) |
| `incident_runs` | enabled | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | — | — | — |
| `installed_templates` | enabled | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid())<br>public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role' | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role' | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role' | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role' |
| `internal.cron_tokens` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `internal.db_health_samples` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `internal.detector_slo_state` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `internal.index_usage_snapshots` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `internal.partitioned_families` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `internal.query_perf_baseline` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `internal.query_perf_snapshots` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `internal.query_stats_snapshots` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `internal.rollback_snapshots` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `internal.table_activity_snapshots` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `internal.wal_snapshots` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `ip_rate_limits` | enabled | public: current_setting('request.jwt.claim.role', true) = 'service_role' | public: current_setting('request.jwt.claim.role', true) = 'service_role' | public: current_setting('request.jwt.claim.role', true) = 'service_role' | public: current_setting('request.jwt.claim.role', true) = 'service_role' |
| `ip_whitelist` | enabled | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) |
| `ir_playbook_steps` | enabled | public: playbook_id IN (SELECT id FROM public.ir_playbooks WHERE workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())))<br>public: playbook_id IN (SELECT id FROM public.ir_playbooks p WHERE public.is_workspace_admin(auth.uid(), p.workspace_id)) | public: playbook_id IN (SELECT id FROM public.ir_playbooks p WHERE public.is_workspace_admin(auth.uid(), p.workspace_id)) | public: playbook_id IN (SELECT id FROM public.ir_playbooks p WHERE public.is_workspace_admin(auth.uid(), p.workspace_id)) | public: playbook_id IN (SELECT id FROM public.ir_playbooks p WHERE public.is_workspace_admin(auth.uid(), p.workspace_id)) |
| `ir_playbooks` | enabled | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))<br>public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) OR owner_id = auth.uid() | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: owner_id = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: owner_id = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) |
| `ir_tabletop_exercises` | enabled | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))<br>public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: public.is_workspace_admin(auth.uid(), workspace_id) |
| `kb_article_versions` | enabled | authenticated: article_id IN (SELECT id FROM public.kb_articles WHERE knowledge_base_id IN (SELECT id FROM public.knowledge_bases WHERE work | authenticated: article_id IN (SELECT id FROM public.kb_articles WHERE knowledge_base_id IN (SELECT id FROM public.knowledge_bases WHERE work | — | — |
| `kb_articles` | enabled | public: status = 'published'<br>authenticated: knowledge_base_id IN (SELECT id FROM public.knowledge_bases WHERE workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) | authenticated: knowledge_base_id IN (SELECT id FROM public.knowledge_bases WHERE workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) | authenticated: knowledge_base_id IN (SELECT id FROM public.knowledge_bases WHERE workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) | authenticated: knowledge_base_id IN (SELECT id FROM public.knowledge_bases WHERE workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) |
| `kb_query_gaps` | enabled | authenticated: knowledge_base_id IN (SELECT id FROM public.knowledge_bases WHERE workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) | authenticated: knowledge_base_id IN (SELECT id FROM public.knowledge_bases WHERE workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) | authenticated: knowledge_base_id IN (SELECT id FROM public.knowledge_bases WHERE workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) | authenticated: knowledge_base_id IN (SELECT id FROM public.knowledge_bases WHERE workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) |
| `kb_translations` | enabled | authenticated: article_id IN (SELECT id FROM public.kb_articles WHERE knowledge_base_id IN (SELECT id FROM public.knowledge_bases WHERE work | authenticated: article_id IN (SELECT id FROM public.kb_articles WHERE knowledge_base_id IN (SELECT id FROM public.knowledge_bases WHERE work | authenticated: article_id IN (SELECT id FROM public.kb_articles WHERE knowledge_base_id IN (SELECT id FROM public.knowledge_bases WHERE work | authenticated: article_id IN (SELECT id FROM public.kb_articles WHERE knowledge_base_id IN (SELECT id FROM public.knowledge_bases WHERE work |
| `knowledge_bases` | enabled | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) |
| `knowledge_entities` | enabled | authenticated: true<br>public: workspace_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = knowledge_entities.workspace_id AND<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'membe<br>public: workspace_id IS NULL | public: EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = knowledge_entities.workspace_id AND user_id = auth.uid())<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'membe | public: EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = knowledge_entities.workspace_id AND user_id = auth.uid())<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'membe | public: EXISTS (SELECT 1 FROM public.workspace_members WHERE workspace_id = knowledge_entities.workspace_id AND user_id = auth.uid())<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'membe |
| `knowledge_graph_health` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `knowledge_graph_health_v` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `knowledge_links` | enabled | authenticated: workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid()) | authenticated: workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid()) | — | authenticated: workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid()) |
| `knowledge_relations` | enabled | authenticated: true<br>public: EXISTS (SELECT 1 FROM public.knowledge_entities e JOIN public.workspace_members m ON m.workspace_id = e.workspace_id WHERE e.id = kn<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() ) OR current_setting('request.jwt.cla | public: EXISTS (SELECT 1 FROM public.knowledge_entities e JOIN public.workspace_members m ON m.workspace_id = e.workspace_id WHERE e.id = kn<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() ) OR current_setting('request.jwt.cla | public: EXISTS (SELECT 1 FROM public.knowledge_entities e JOIN public.workspace_members m ON m.workspace_id = e.workspace_id WHERE e.id = kn<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() ) OR current_setting('request.jwt.cla | public: EXISTS (SELECT 1 FROM public.knowledge_entities e JOIN public.workspace_members m ON m.workspace_id = e.workspace_id WHERE e.id = kn<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() ) OR current_setting('request.jwt.cla |
| `lgpd_settings` | enabled | public: TRUE<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c |
| `llm_cost_by_caller` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `managed_secrets` | enabled | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) OR owner_id = auth.uid() | public: public.is_workspace_admin(auth.uid(), workspace_id) AND created_by = auth.uid()<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: owner_id = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: owner_id = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) |
| `mcp_servers` | enabled | authenticated: workspace_id IN (SELECT id FROM public.workspaces WHERE owner_id = auth.uid())<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() )<br>public: auth.role() = 'service_role'<br>authenticated: owner_id = (SELECT auth.uid()) | authenticated: workspace_id IN (SELECT id FROM public.workspaces WHERE owner_id = auth.uid())<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() )<br>public: auth.role() = 'service_role'<br>authenticated: owner_id = (SELECT auth.uid()) | authenticated: workspace_id IN (SELECT id FROM public.workspaces WHERE owner_id = auth.uid())<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() )<br>public: auth.role() = 'service_role'<br>authenticated: owner_id = (SELECT auth.uid()) | authenticated: workspace_id IN (SELECT id FROM public.workspaces WHERE owner_id = auth.uid())<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() )<br>public: auth.role() = 'service_role'<br>authenticated: owner_id = (SELECT auth.uid()) |
| `mcp_tools` | enabled | authenticated: workspace_id IN (SELECT id FROM public.workspaces WHERE owner_id = auth.uid()) | authenticated: workspace_id IN (SELECT id FROM public.workspaces WHERE owner_id = auth.uid()) | authenticated: workspace_id IN (SELECT id FROM public.workspaces WHERE owner_id = auth.uid()) | authenticated: workspace_id IN (SELECT id FROM public.workspaces WHERE owner_id = auth.uid()) |
| `model_pricing` | enabled | authenticated: true<br>authenticated: true | — | — | — |
| `notebook_canvases` | enabled | authenticated: EXISTS ( SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = notebook_canvases.workspace_id AND wm.user_id = au | authenticated: created_by = auth.uid() AND EXISTS ( SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = notebook_canvases.work | authenticated: EXISTS ( SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = notebook_canvases.workspace_id AND wm.user_id = au | authenticated: created_by = auth.uid() |
| `notebook_note_templates` | enabled | authenticated: workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid()) | authenticated: workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid()) | authenticated: workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid()) | authenticated: workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid()) AND is_builtin = FALS |
| `notebook_note_versions` | enabled | authenticated: workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid()) | authenticated: workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid()) | — | authenticated: workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid()) |
| `notebook_notes` | enabled | authenticated: workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid()) | authenticated: workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid()) | authenticated: workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid()) | authenticated: workspace_id IN (SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = auth.uid()) |
| `notebook_podcasts` | enabled | authenticated: EXISTS ( SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = notebook_podcasts.workspace_id AND wm.user_id = au | authenticated: created_by = auth.uid() AND EXISTS ( SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = notebook_podcasts.work | authenticated: created_by = auth.uid() OR public.is_workspace_admin(auth.uid()) | authenticated: created_by = auth.uid() OR public.is_workspace_admin(auth.uid()) |
| `notification_templates` | enabled | public: workspace_id IS NULL OR workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid())<br>public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role'<br>service_role: true | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role'<br>service_role: true | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role'<br>service_role: true | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role'<br>service_role: true |
| `notifications` | enabled | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid())<br>public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role'<br>service_role: true | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role'<br>service_role: true | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role'<br>service_role: true | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role'<br>service_role: true |
| `oncall_schedule` | enabled | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) AND user_id = auth.uid() | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) OR user_id = auth.uid() | public: public.is_workspace_admin(auth.uid(), workspace_id) |
| `oncall_schedule_emails` | enabled | authenticated: user_id = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) |
| `oncall_schedule_safe` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `openclaw_agent_templates` | enabled | authenticated: true | authenticated: public.is_platform_admin(auth.uid()) | authenticated: public.is_platform_admin(auth.uid()) | authenticated: public.is_platform_admin(auth.uid()) |
| `openclaw_deployments` | enabled | authenticated: EXISTS ( SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = openclaw_deployments.workspace_id AND wm.user_id = | authenticated: EXISTS ( SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = openclaw_deployments.workspace_id AND wm.user_id = | authenticated: EXISTS ( SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = openclaw_deployments.workspace_id AND wm.user_id = | — |
| `openclaw_events` | enabled | authenticated: workspace_id IS NULL OR EXISTS ( SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = openclaw_events.workspace_ | — | — | — |
| `openclaw_whatsapp_instances` | enabled | authenticated: EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = openclaw_whatsapp_instances.workspace_id AND wm.use | authenticated: EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = openclaw_whatsapp_instances.workspace_id AND wm.use | authenticated: EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = openclaw_whatsapp_instances.workspace_id AND wm.use | authenticated: EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = openclaw_whatsapp_instances.workspace_id AND wm.use |
| `openclaw_whatsapp_messages` | enabled | authenticated: EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = openclaw_whatsapp_messages.workspace_id AND wm.user | authenticated: EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = openclaw_whatsapp_messages.workspace_id AND wm.user | authenticated: EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = openclaw_whatsapp_messages.workspace_id AND wm.user | — |
| `oracle_history` | enabled | authenticated: auth.uid() = user_id | authenticated: auth.uid() = user_id | — | authenticated: auth.uid() = user_id |
| `pentest_engagements` | enabled | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | public: public.is_workspace_admin(auth.uid(), workspace_id) | public: public.is_workspace_admin(auth.uid(), workspace_id) | public: public.is_workspace_admin(auth.uid(), workspace_id) |
| `pentest_findings` | enabled | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) OR created_by = auth.uid() | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: created_by = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: created_by = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) |
| `permissions` | enabled | public: auth.role() = 'authenticated'<br>public: auth.role() = 'service_role'<br>authenticated: true | public: auth.role() = 'service_role'<br>authenticated: ((workspace_id IN ( SELECT public.get_user_workspace_ids(auth.uid()) AS get_user_workspace_ids)) AND ((user_id = auth.uid())  | public: auth.role() = 'service_role'<br>authenticated: ((user_id = auth.uid()) OR public.is_workspace_admin(auth.uid(), workspace_id)) | public: auth.role() = 'service_role'<br>authenticated: ((user_id = ( SELECT auth.uid() AS uid)) OR public.is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)) |
| `personal_data_inventory` | enabled | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() ) OR current_setting('request.jwt.cla<br>public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) OR c |
| `pg_net_smoke_runs` | enabled | authenticated: (EXISTS ( SELECT 1 FROM public.user_roles ur WHERE ((ur.user_id = auth.uid()) AND (ur.role_key = 'platform_admin'::text)))) | — | — | — |
| `platform_admins` | forced | — | — | — | — |
| `postmortem_action_items` | enabled | public: postmortem_id IN ( SELECT id FROM public.postmortems WHERE workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) )<br>public: EXISTS ( SELECT 1 FROM public.postmortems p WHERE p.id = postmortem_id AND (p.author_id = auth.uid() OR public.is_workspace_admin(au | public: EXISTS ( SELECT 1 FROM public.postmortems p WHERE p.id = postmortem_id AND (p.author_id = auth.uid() OR public.is_workspace_admin(au | public: EXISTS ( SELECT 1 FROM public.postmortems p WHERE p.id = postmortem_id AND (p.author_id = auth.uid() OR public.is_workspace_admin(au | public: EXISTS ( SELECT 1 FROM public.postmortems p WHERE p.id = postmortem_id AND (p.author_id = auth.uid() OR public.is_workspace_admin(au |
| `postmortems` | enabled | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) AND author_id = auth.uid() | public: author_id = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) | public: author_id = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) |
| `prompt_ab_tests` | enabled | authenticated: agent_id IN (SELECT a.id FROM public.agents a WHERE a.user_id = auth.uid()) | authenticated: agent_id IN (SELECT a.id FROM public.agents a WHERE a.user_id = auth.uid()) | authenticated: agent_id IN (SELECT a.id FROM public.agents a WHERE a.user_id = auth.uid()) | authenticated: agent_id IN (SELECT a.id FROM public.agents a WHERE a.user_id = auth.uid()) |
| `prompt_experiment_runs` | enabled | authenticated: experiment_id IN ( SELECT id FROM public.prompt_experiments WHERE workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) | authenticated: experiment_id IN ( SELECT id FROM public.prompt_experiments WHERE workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) | — | — |
| `prompt_experiments` | enabled | authenticated: workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT get_user_workspace_ids(auth.uid())) AND created_by = auth.uid() | authenticated: created_by = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id) | authenticated: created_by = auth.uid() OR is_workspace_admin(auth.uid(), workspace_id) |
| `prompt_versions` | enabled | authenticated: EXISTS ( SELECT 1 FROM public.agents a WHERE a.id = prompt_versions.agent_id AND a.user_id = (SELECT auth.uid()) )<br>authenticated: EXISTS ( SELECT 1 FROM public.agents a WHERE a.id = prompt_versions.agent_id AND public.is_workspace_admin((SELECT auth.uid() | authenticated: EXISTS ( SELECT 1 FROM public.agents a WHERE a.id = prompt_versions.agent_id AND a.user_id = (SELECT auth.uid()) ) | — | — |
| `queue_items` | enabled | public: workspace_id IS NULL OR workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid())<br>public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role'<br>service_role: true | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role'<br>service_role: true | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role'<br>service_role: true | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role'<br>service_role: true |
| `rate_limit_entries` | enabled | public: false | public: false | public: false | public: false |
| `rate_limit_hits` | enabled | — | — | — | — |
| `rate_limit_logs` | enabled | public: auth.role() = 'service_role' | public: auth.role() = 'service_role' | public: auth.role() = 'service_role' | public: auth.role() = 'service_role' |
| `replay_forks` | enabled | public: auth.uid() = user_id | public: auth.uid() = user_id | public: auth.uid() = user_id | public: auth.uid() = user_id |
| `restore_field_presets` | enabled | public: auth.uid() = user_id | public: auth.uid() = user_id | public: auth.uid() = user_id | public: auth.uid() = user_id |
| `retention_job_runs` | enabled | authenticated: EXISTS ( SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role_key = 'platform_admin' ) | — | — | — |
| `risk_register` | enabled | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) OR owner_id = auth.uid() | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: owner_id = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) | authenticated: owner_id = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) |
| `risk_review_events` | enabled | public: risk_id IN (SELECT id FROM public.risk_register WHERE workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))) | public: risk_id IN (SELECT id FROM public.risk_register WHERE public.is_workspace_admin(auth.uid(), workspace_id)) | — | — |
| `role_permissions` | enabled | public: auth.role() = 'authenticated'<br>public: auth.role() = 'service_role'<br>authenticated: true<br>authenticated: ( workspace_id IS NULL AND EXISTS ( SELECT 1 FROM public.workspace_members wm WHERE wm.user_id = (SELECT auth.uid()) ) ) OR w | public: auth.role() = 'service_role'<br>authenticated: public.is_workspace_admin((SELECT auth.uid()), workspace_id) | public: auth.role() = 'service_role'<br>authenticated: public.is_workspace_admin((SELECT auth.uid()), workspace_id) | public: auth.role() = 'service_role'<br>authenticated: public.is_workspace_admin((SELECT auth.uid()), workspace_id) |
| `roles` | enabled | public: auth.role() = 'authenticated'<br>public: auth.role() = 'service_role'<br>authenticated: is_active = true<br>authenticated: ( workspace_id IS NULL AND EXISTS ( SELECT 1 FROM public.workspace_members wm WHERE wm.user_id = (SELECT auth.uid()) ) ) OR w | public: auth.role() = 'service_role'<br>authenticated: public.is_workspace_admin((SELECT auth.uid()), workspace_id) | public: auth.role() = 'service_role'<br>authenticated: public.is_workspace_admin((SELECT auth.uid()), workspace_id) | public: auth.role() = 'service_role'<br>authenticated: public.is_workspace_admin((SELECT auth.uid()), workspace_id) |
| `sbom_components` | enabled | public: snapshot_id IN (SELECT id FROM public.sbom_snapshots WHERE workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))) | public: snapshot_id IN (SELECT id FROM public.sbom_snapshots WHERE public.is_workspace_admin(auth.uid(), workspace_id)) | — | — |
| `sbom_snapshots` | enabled | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | public: public.is_workspace_admin(auth.uid(), workspace_id) | — | public: public.is_workspace_admin(auth.uid(), workspace_id) |
| `secret_rotation_events` | enabled | public: secret_id IN ( SELECT id FROM public.managed_secrets WHERE workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) ) | public: rotated_by = auth.uid() AND secret_id IN ( SELECT id FROM public.managed_secrets WHERE public.is_workspace_admin(auth.uid(), workspa | — | — |
| `security_alerts` | enabled | public: workspace_id IN ( SELECT wm.workspace_id FROM public.workspace_members wm WHERE wm.user_id = (SELECT auth.uid()) ) | — | authenticated: public.is_workspace_admin(auth.uid(), security_alerts.workspace_id) | — |
| `security_config` | enabled | — | — | — | — |
| `security_events` | enabled | public: user_id = auth.uid() OR workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() )<br>public: auth.role() = 'service_role'<br>authenticated: workspace_id IS NOT NULL AND public.is_workspace_admin(auth.uid(), workspace_id)<br>service_role: true | public: auth.role() = 'service_role'<br>service_role: true | public: auth.role() = 'service_role'<br>service_role: true | public: auth.role() = 'service_role'<br>service_role: true |
| `semantic_dictionary` | enabled | authenticated: public.is_workspace_admin(auth.uid()) | — | — | — |
| `session_traces` | enabled | authenticated: session_id IN (SELECT id FROM sessions WHERE user_id = auth.uid()) | authenticated: session_id IN (SELECT id FROM sessions WHERE user_id = auth.uid()) | authenticated: false | authenticated: false |
| `sessions` | enabled | authenticated: user_id = auth.uid() | authenticated: user_id = auth.uid() | authenticated: user_id = auth.uid() | authenticated: user_id = auth.uid() |
| `skill_harvest_candidates` | enabled | authenticated: public.is_workspace_admin((SELECT auth.uid())) | authenticated: public.is_workspace_admin((SELECT auth.uid())) | authenticated: public.is_workspace_admin((SELECT auth.uid())) | authenticated: public.is_workspace_admin((SELECT auth.uid())) |
| `skill_harvest_checkpoints` | enabled | authenticated: user_id = auth.uid() | authenticated: user_id = auth.uid() | authenticated: user_id = auth.uid() | authenticated: user_id = auth.uid() |
| `skill_harvest_runs` | enabled | authenticated: public.is_workspace_admin((SELECT auth.uid()))<br>authenticated: true | — | — | — |
| `skill_harvest_runs_old` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `skill_marketplace_meta` | enabled | authenticated: true | authenticated: creator_id = auth.uid() | authenticated: creator_id = auth.uid() | authenticated: creator_id = auth.uid() |
| `skill_purchases` | enabled | authenticated: buyer_id = auth.uid() OR creator_id = auth.uid() | authenticated: buyer_id = auth.uid() | — | — |
| `skill_reclassification_reviews` | enabled | authenticated: true<br>authenticated: requested_by = auth.uid() | authenticated: requested_by = (SELECT auth.uid()) AND status = 'pendente' AND reviewed_by IS NULL<br>authenticated: requested_by = auth.uid() | authenticated: is_workspace_admin((SELECT auth.uid()))<br>authenticated: requested_by = auth.uid() | authenticated: requested_by = auth.uid() |
| `skill_reclassification_reviews_old` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `skill_registry` | enabled | authenticated: is_public = true OR workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) OR created_by = auth.uid() | public: (workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) AND<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) OR created_by = auth.uid() | public: (workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin') ) AND<br>authenticated: is_public = true AND public.is_workspace_admin((SELECT auth.uid()))<br>authenticated: created_by = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) | public: (workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role = 'owner' ) AND workspace_i<br>authenticated: created_by = auth.uid() OR public.is_workspace_admin(auth.uid(), workspace_id) |
| `skill_registry_old` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `skill_registry_safe` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `skill_reviews` | enabled | authenticated: true | authenticated: reviewer_id = auth.uid() | authenticated: reviewer_id = auth.uid() | authenticated: reviewer_id = auth.uid() |
| `slack_agent_notifications` | enabled | authenticated: public.is_workspace_admin(workspace_id)<br>service_role: true | authenticated: public.is_workspace_admin(workspace_id)<br>service_role: true | authenticated: public.is_workspace_admin(workspace_id)<br>service_role: true | authenticated: public.is_workspace_admin(workspace_id)<br>service_role: true |
| `slack_bot_bindings` | enabled | authenticated: public.is_workspace_admin(workspace_id)<br>service_role: true | authenticated: public.is_workspace_admin(workspace_id)<br>service_role: true | authenticated: public.is_workspace_admin(workspace_id)<br>service_role: true | authenticated: public.is_workspace_admin(workspace_id)<br>service_role: true |
| `slack_channel_routes` | enabled | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) |
| `slack_dispatch_dlq` | enabled | authenticated: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid())<br>service_role: true | service_role: true | service_role: true | service_role: true |
| `slack_dispatch_health` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `slack_dlq_stats` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `slack_event_dedupe` | enabled | service_role: true<br>authenticated: (EXISTS ( SELECT 1 FROM public.user_roles ur WHERE ((ur.user_id = auth.uid()) AND (ur.role_key = ANY (ARRAY['admin'::text, 'o | service_role: true | service_role: true | service_role: true |
| `slack_rag_sources` | enabled | authenticated: public.is_workspace_admin(workspace_id)<br>service_role: true | authenticated: public.is_workspace_admin(workspace_id)<br>service_role: true | authenticated: public.is_workspace_admin(workspace_id)<br>service_role: true | authenticated: public.is_workspace_admin(workspace_id)<br>service_role: true |
| `slack_user_cache` | enabled | authenticated: EXISTS ( SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid() AND ur.role_key IN ('admin', 'owner') )<br>service_role: true | service_role: true | service_role: true | service_role: true |
| `slack_workspace_config` | enabled | authenticated: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: EXISTS ( SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = slack_workspace_config.workspace_id AND wm.user_id | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | authenticated: public.is_workspace_admin(auth.uid(), workspace_id) |
| `slo_metrics_hourly` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `spans` | enabled | service_role: true | service_role: true | service_role: true | service_role: true |
| `synthetic_checks` | enabled | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | public: public.is_workspace_admin(auth.uid(), workspace_id) AND created_by = auth.uid() | public: public.is_workspace_admin(auth.uid(), workspace_id) | public: public.is_workspace_admin(auth.uid(), workspace_id) |
| `synthetic_results` | enabled | public: check_id IN ( SELECT id FROM public.synthetic_checks WHERE workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) ) | — | — | — |
| `task_queues` | enabled | public: workspace_id IS NULL OR workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid())<br>public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role'<br>service_role: true | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role'<br>service_role: true | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role'<br>service_role: true | public: workspace_id IN (SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() AND role IN ('owner','admin'))<br>public: current_setting('request.jwt.claim.role', true) = 'service_role'<br>service_role: true |
| `template_skill_links` | enabled | authenticated: true<br>authenticated: public.is_workspace_admin((SELECT auth.uid())) | authenticated: public.is_workspace_admin((SELECT auth.uid())) | authenticated: public.is_workspace_admin((SELECT auth.uid())) | authenticated: public.is_workspace_admin((SELECT auth.uid())) |
| `test_cases` | enabled | authenticated: dataset_id IN (SELECT ed.id FROM evaluation_datasets ed WHERE ed.workspace_id IN (SELECT public.get_user_workspace_ids(auth.u | authenticated: dataset_id IN (SELECT ed.id FROM evaluation_datasets ed WHERE ed.workspace_id IN (SELECT public.get_user_workspace_ids(auth.u | authenticated: dataset_id IN (SELECT ed.id FROM evaluation_datasets ed WHERE ed.workspace_id IN (SELECT public.get_user_workspace_ids(auth.u | authenticated: dataset_id IN (SELECT ed.id FROM evaluation_datasets ed WHERE ed.workspace_id IN (SELECT public.get_user_workspace_ids(auth.u |
| `tool_integrations` | enabled | authenticated: workspace_id IN (SELECT id FROM public.workspaces WHERE owner_id = auth.uid()) | authenticated: workspace_id IN (SELECT id FROM public.workspaces WHERE owner_id = auth.uid()) | authenticated: workspace_id IN (SELECT id FROM public.workspaces WHERE owner_id = auth.uid()) | authenticated: workspace_id IN (SELECT id FROM public.workspaces WHERE owner_id = auth.uid()) |
| `tool_policies` | enabled | authenticated: agent_id IN (SELECT id FROM agents WHERE user_id = auth.uid()) | authenticated: agent_id IN (SELECT id FROM agents WHERE user_id = auth.uid()) | authenticated: agent_id IN (SELECT id FROM agents WHERE user_id = auth.uid()) | authenticated: agent_id IN (SELECT id FROM agents WHERE user_id = auth.uid()) |
| `trace_events` | enabled | authenticated: session_trace_id IN ( SELECT st.id FROM session_traces st JOIN sessions s ON st.session_id = s.id WHERE s.user_id = auth.uid( | authenticated: session_trace_id IN ( SELECT st.id FROM session_traces st JOIN sessions s ON st.session_id = s.id WHERE s.user_id = auth.uid( | authenticated: false | authenticated: false |
| `trace_events_v` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `trace_events_v2` | enabled | authenticated: public.is_workspace_admin((SELECT auth.uid()), workspace_id) | authenticated: public.is_workspace_admin((SELECT auth.uid()), workspace_id) | authenticated: public.is_workspace_admin((SELECT auth.uid()), workspace_id) | authenticated: public.is_workspace_admin((SELECT auth.uid()), workspace_id) |
| `trace_events_v2_2026_09` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `trace_events_v2_2026_10` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `trace_events_v2_2026_11` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `trace_events_v2_2026_12` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `trace_events_v2_2027_01` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `trace_events_v2_2027_02` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `trace_events_v2_2027_03` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `trace_events_v2_2027_04` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `trace_events_v2_2027_05` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `trace_events_v2_2027_06` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `trace_events_v2_2027_07` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `trace_events_v2_2027_08` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `trace_events_v2_2027_09` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `trace_events_v2_2027_10` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `trace_events_v2_2027_11` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `trace_events_v2_2027_12` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `traces` | enabled | service_role: true | service_role: true | service_role: true | service_role: true |
| `usage_records` | enabled | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) |
| `usage_records_cost_safe` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `user_2fa` | enabled | authenticated: auth.uid() = user_id<br>authenticated: user_id = auth.uid() | authenticated: auth.uid() = user_id<br>authenticated: user_id = auth.uid() | authenticated: auth.uid() = user_id<br>authenticated: user_id = auth.uid() | authenticated: auth.uid() = user_id<br>authenticated: user_id = auth.uid() |
| `user_filter_preferences` | enabled | public: auth.uid() = user_id<br>authenticated: user_id = auth.uid() | public: auth.uid() = user_id<br>authenticated: user_id = auth.uid() | public: auth.uid() = user_id<br>authenticated: user_id = auth.uid() | public: auth.uid() = user_id<br>authenticated: user_id = auth.uid() |
| `user_filter_preferences_old` | não encontrado | sem RLS | sem RLS | sem RLS | sem RLS |
| `user_research_configs` | enabled | authenticated: auth.uid() = user_id | authenticated: auth.uid() = user_id | authenticated: auth.uid() = user_id | authenticated: auth.uid() = user_id |
| `user_roles` | enabled | public: workspace_id IN ( SELECT workspace_id FROM public.workspace_members WHERE user_id = auth.uid() )<br>public: EXISTS ( SELECT 1 FROM public.user_roles ur JOIN public.roles r ON ur.role_key = r.key WHERE ur.user_id = auth.uid() AND ur.workspac<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))<br>authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | public: EXISTS ( SELECT 1 FROM public.user_roles ur JOIN public.roles r ON ur.role_key = r.key WHERE ur.user_id = auth.uid() AND ur.workspac<br>authenticated: public.is_workspace_admin(auth.uid(), workspace_id) AND user_id <> auth.uid() AND role_key <> 'workspace_admin' AND EXISTS (S<br>authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | public: EXISTS ( SELECT 1 FROM public.user_roles ur JOIN public.roles r ON ur.role_key = r.key WHERE ur.user_id = auth.uid() AND ur.workspac<br>authenticated: public.is_workspace_admin(auth.uid(), workspace_id) AND user_id <> auth.uid() AND role_key <> 'workspace_admin'<br>authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | public: EXISTS ( SELECT 1 FROM public.user_roles ur JOIN public.roles r ON ur.role_key = r.key WHERE ur.user_id = auth.uid() AND ur.workspac<br>authenticated: public.is_workspace_admin(auth.uid(), workspace_id) AND role_key <> 'workspace_admin'<br>authenticated: public.is_workspace_admin(auth.uid(), workspace_id) |
| `vector_indexes` | enabled | authenticated: knowledge_base_id IN (SELECT kb.id FROM knowledge_bases kb WHERE kb.workspace_id IN (SELECT public.get_user_workspace_ids(aut | authenticated: knowledge_base_id IN (SELECT kb.id FROM knowledge_bases kb WHERE kb.workspace_id IN (SELECT public.get_user_workspace_ids(aut | authenticated: knowledge_base_id IN (SELECT kb.id FROM knowledge_bases kb WHERE kb.workspace_id IN (SELECT public.get_user_workspace_ids(aut | authenticated: knowledge_base_id IN (SELECT kb.id FROM knowledge_bases kb WHERE kb.workspace_id IN (SELECT public.get_user_workspace_ids(aut |
| `vendor_assessments` | enabled | public: vendor_id IN ( SELECT id FROM public.vendors WHERE workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) ) | public: assessed_by = auth.uid() AND vendor_id IN ( SELECT id FROM public.vendors WHERE public.is_workspace_admin(auth.uid(), workspace_id)  | — | — |
| `vendor_documents` | enabled | public: vendor_id IN ( SELECT id FROM public.vendors WHERE workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) ) | public: uploaded_by = auth.uid() AND vendor_id IN ( SELECT id FROM public.vendors WHERE public.is_workspace_admin(auth.uid(), workspace_id)  | — | public: vendor_id IN ( SELECT id FROM public.vendors WHERE public.is_workspace_admin(auth.uid(), workspace_id) ) |
| `vendors` | enabled | public: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid()))<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | public: public.is_workspace_admin(auth.uid(), workspace_id) AND created_by = auth.uid()<br>authenticated: workspace_id IN (SELECT public.get_user_workspace_ids(auth.uid())) | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: public.is_workspace_admin(auth.uid(), workspace_id) | public: public.is_workspace_admin(auth.uid(), workspace_id)<br>authenticated: public.is_workspace_admin(auth.uid(), workspace_id) |
| `voice_sessions` | enabled | public: auth.uid() = user_id | public: auth.uid() = user_id | public: auth.uid() = user_id | public: auth.uid() = user_id |
| … +20 linhas — lista completa em `context.json` | | | | | |

> `—` com RLS ligado = ninguém além de service_role. `sem RLS` = qualquer chave anon lê/escreve tudo.

## Onde o RLS é IGNORADO (service_role) — 348 arquivo(s)

- `docs/db/voltas/20261227140100_set_role_permission_sem_public.sql`
- `docs/db/voltas/20261228100000_poda_de_traces_so_servidor.sql`
- `docs/db/voltas/20261228100100_segredo_do_workspace_em_texto.sql`
- `docs/db/voltas/20261228100200_papel_de_plataforma_nao_autoatribuivel.sql`
- `docs/db/voltas/20261228100300_papeis_de_membro_coerentes.sql`
- `docs/db/voltas/20261228100500_busca_do_notebook_por_colecao.sql`
- `docs/db/voltas/20261228100600_slo_summary_real.sql`
- `docs/db/voltas/20261228100900_rotinas_que_faltavam_agendar.sql`
- `docs/db/voltas/20261228101400_fila_de_cadencia_por_workspace.sql`
- `docs/db/voltas/20261228101500_remove_hybrid_search_legada.sql`
- `docs/db/voltas/20261228200300_deploy_exige_agents_deploy.sql`
- `docs/db/voltas/20261228200900_aviso_slack_le_o_cofre.sql`
- `docs/db/voltas/20261228300000_papeis_so_admin_da_plataforma.sql`
- `docs/db/voltas/20261228300300_trilha_de_auditoria_le_audit_log_v2.sql`
- `docs/db/voltas/20261228300500_enforce_budget_para_admin_e_cron.sql`
- `docs/db/voltas/20261228301100_busca_hibrida.sql`
- `docs/db/voltas/20261228400000_record_dr_step_exige_dono_ou_admin.sql`
- `docs/db/voltas/20261228400200_rpc_de_slo_sem_anon.sql`
- `docs/db/voltas/20261228400300_check_budget_soma_todo_consumo.sql`
- `docs/db/voltas/20261228400700_lgpd_prazos_e_revisoes_agendados.sql`
- `docs/db/voltas/20261228400900_leitura_admin_sem_papel_inexistente.sql`
- `docs/db/voltas/20261228401200_learn_agent_skill_acentos.sql`
- `docs/db/voltas/20261229100000_carteira_de_ia_conforme_decisoes.sql`
- `docs/db/voltas/20261230080000_creditos_consumo_debita_e_renovacao_nao_derruba_saldo.sql`
- `e2e/auth-flows.spec.ts`
- `e2e/helpers/auth-fixtures.ts`
- `e2e/helpers/backend-simulado.ts`
- `scripts/ai-context/cenarios.mjs`
- `scripts/ai-context/gerar.unit.mjs`
- `scripts/ci/check-bundle-secrets.mjs`
- `scripts/ci/check-bundle-secrets.unit.mjs`
- `scripts/ci/check-pr-workflow-secrets.unit.mjs`
- `scripts/ci/check-workflow-db-trigger.mjs`
- `scripts/ci/conta-usuarios-rls.mjs`
- `scripts/ci/db-policy-tenant.mjs`
- `scripts/ci/db-policy-tenant.unit.mjs`
- `scripts/edge-validation/test-exaustivo.cjs`
- `scripts/inventario/gerar-banco.mjs`
- `scripts/regras_negocio/generate.py`
- `scripts/supabase_snapshot/snapshot.py`
- `scripts/sync-dependabot-findings.mjs`
- `scripts/sync-dependabot-findings.unit.mjs`
- `src/components/crm/CadenceRunsPanel.tsx`
- `src/components/security/RedTeamingPanel.tsx`
- `src/components/security/SecurityEventsPanel.tsx`
- `src/pages/DeploymentsPage.tsx`
- `src/pages/PartitioningDocsPage.tsx`
- `src/services/crmCadenceService.ts`
- `src/services/documentIngestionService.ts`
- `src/services/presets/connectorPresets.ts`
- `src/services/presets/credentialPresets.ts`
- `src/services/rbacService.ts`
- `src/services/secretsRotationService.ts`
- `src/services/securityService.ts`
- `src/test/a2a-card-inquilino.test.ts`
- `src/test/cobertura-embedding-sem-cron.test.ts`
- `src/test/cofre-credencial-com-dono.test.ts`
- `src/test/cron-executor-target-guard.test.ts`
- `src/test/cron-rag-embed-backfill.test.ts`
- `src/test/doc-parse-dono.test.ts`
- `src/test/guardrails-motor-chamada-interna.test.ts`
- `src/test/notification-sender-escopo.test.ts`
- `src/test/queue-worker-alvo.test.ts`
- `src/test/rag-embed-workspace-authz.test.ts`
- `src/test/rate-limit-compartilhado.test.ts`
- `src/test/rbac-permissoes-editaveis.test.ts`
- `src/test/segredo-workspace-servidor.test.ts`
- `src/test/slack-dlq-discard-permissao.test.ts`
- `src/test/test-runner-dataset-e-persistencia.test.ts`
- `src/test/upload-sem-upsert.test.ts`
- `src/test/visual-search-busca-interna.test.ts`
- `supabase/functions/_shared/auth.ts`
- `supabase/functions/_shared/breakerEvents.ts`
- `supabase/functions/_shared/callerIdentity.ts`
- `supabase/functions/_shared/contract-schemas_test.ts`
- `supabase/functions/_shared/cors.ts`
- `supabase/functions/_shared/edgeTelemetry.ts`
- `supabase/functions/_shared/otel.ts`
- `supabase/functions/_shared/promo-tarefas/eventos.ts`
- `supabase/functions/_shared/queueTargets.ts`
- `supabase/functions/_shared/requireEnv.ts`
- `supabase/functions/_shared/runtimeAlerts.ts`
- `supabase/functions/_shared/scheduleTarget.ts`
- `supabase/functions/_shared/workspaceSecrets.ts`
- `supabase/functions/a2a-server/index.ts`
- `supabase/functions/agent-eval-runner/index.ts`
- `supabase/functions/agent-workflow-runner/index.ts`
- `supabase/functions/automation-pipeline/index.ts`
- `supabase/functions/code-interpreter-execute/index.ts`
- `supabase/functions/computer-use-execute/index.ts`
- `supabase/functions/cost-calculator/index.ts`
- `supabase/functions/crm-bitrix-sync/index.ts`
- `supabase/functions/crm-cadence-runner/index.ts`
- `supabase/functions/crm-event-dispatch/index.ts`
- `supabase/functions/cron-executor/index.ts`
- `supabase/functions/datahub-mcp-server/index.ts`
- `supabase/functions/datahub-query/index.ts`
- `supabase/functions/doc-parse/index.ts`
- `supabase/functions/doc-rechunk/index.ts`
- `supabase/functions/dr-orchestrator/index.ts`
- `supabase/functions/eval-engine-v2/index.ts`
- `supabase/functions/eventos-despachante/index.ts`
- `supabase/functions/eventos-inbox/index.ts`
- `supabase/functions/graph-execute/index.ts`
- `supabase/functions/guardrails-engine/index.ts`
- `supabase/functions/health-check/index.ts`
- `supabase/functions/ia-carteira/index.ts`
- `supabase/functions/incident-orchestrator/actions.ts`
- `supabase/functions/incident-orchestrator/index.ts`
- `supabase/functions/kb-analyze-gaps/index.ts`
- `supabase/functions/kb-translate-article/index.ts`
- `supabase/functions/llm-gateway/index.ts`
- `supabase/functions/notebook-podcast-generate/corpus.ts`
- `supabase/functions/notebook-podcast-generate/index.ts`
- `supabase/functions/notification-sender/index.ts`
- `supabase/functions/openclaw-proxy/index.ts`
- `supabase/functions/openclaw-webhook/index.ts`
- `supabase/functions/pg-net-smoke-test/index.ts`
- `supabase/functions/queue-worker/index.ts`
- `supabase/functions/rag-embed-backfill/index.ts`
- `supabase/functions/rag-embed-v2/index.ts`
- `supabase/functions/sbom-scanner/index.ts`
- `supabase/functions/semantic-search/index.ts`
- `supabase/functions/skill-classify-llm/index.ts`
- `supabase/functions/skill-describe-llm/index.ts`
- `supabase/functions/slack-agent-notify/index.ts`
- `supabase/functions/slack-alert-dispatcher/index.ts`
- `supabase/functions/slack-dlq-discard/index.ts`
- `supabase/functions/slack-dlq-discard/permissao.ts`
- `supabase/functions/slack-dlq-retry/index.ts`
- `supabase/functions/slack-events-webhook/index.ts`
- `supabase/functions/slack-rag-sync/index.ts`
- `supabase/functions/slack-verify-connection/index.ts`
- `supabase/functions/synthetic-runner/index.ts`
- `supabase/functions/test-runner/index.ts`
- `supabase/functions/validate-access/index.ts`
- `supabase/functions/visual-search/index.ts`
- `supabase/functions/voice-synthesize/index.ts`
- `supabase/functions/voice-transcribe/index.ts`
- `supabase/functions/whatsapp-outbound/index.ts`
- `supabase/functions/whatsapp-router/index.ts`
- `supabase/functions/whatsapp-webhook/index.ts`
- `supabase/migrations/20260405000001_shared_security_infrastructure.sql`
- `supabase/migrations/20260405000002_rbac_system.sql`
- `supabase/migrations/20260405000003_mcp_servers.sql`
- `supabase/migrations/20260408140000_bitrix24_webhook_routing.sql`
- `supabase/migrations/20260408190000_whatsapp_webhook.sql`
- `supabase/migrations/20260410000001_rate_limiter_distributed.sql`
- `supabase/migrations/20260418164947_0a3769f3-2b54-4782-9f30-2ca4646a5239.sql`
- `supabase/migrations/20260513164034_c690469d-9095-4dbe-b955-e8bcfee5f937.sql`
- … +198 (lista completa em `context.json`)

## Funções SQL `SECURITY DEFINER` (rodam com privilégio do dono, ignoram RLS)

- `accept_workspace_invitation`
- `acknowledge_cost_alert`
- `acknowledge_vulnerability`
- `activate_ir_playbook`
- `admin_audit_rls_automation`
- `admin_audit_security_definer`
- `admin_list_account_lockouts`
- `admin_release_account_lockout`
- `agent_knowledge_context`
- `apply_skill_description`
- `assess_vendor`
- `assign_variant`
- `audit_asset`
- `audit_trigger_fn`
- `auto_assign_admin_role`
- `capture_db_health_sample`
- `capture_perf_snapshot`
- `check_auth_security`
- `check_bloat_and_alert`
- `check_budget`
- `check_budget_alert`
- `check_partition_health`
- `check_rate_limit`
- `check_rate_limit_shared`
- `check_retention_job_health`
- `claim_due_cadence_enrollments`
- `cleanup_auth_attempts`
- `cleanup_orphan_sessions`
- `cleanup_rate_limit_entries`
- `cleanup_slack_ephemeral`
- `close_risk`
- `collections_fill_workspace`
- `complete_dr_drill`
- `complete_game_day`
- `compute_cost_baselines`
- `compute_experiment_stats`
- `create_api_key_bcrypt`
- `create_incident_run`
- `create_partition_if_not_exists`
- `create_pentest_engagement`
- `create_sbom_snapshot`
- `decide_change`
- `decide_skill_reclassification`
- `decommission_asset`
- `detect_cost_anomalies`
- `detect_health_trend_and_alert`
- `detect_perf_regressions`
- `detect_slo_breach_and_alert`
- `detect_slow_queries_and_alert`
- `disable_all_chaos`
- `disable_my_2fa`
- `dispatch_security_alert_to_slack`
- `drop_old_partitions`
- `enable_my_2fa`
- `encrypt_secret_value`
- `enforce_budget`
- `enforce_freeze_window`
- `ensure_monthly_partitions`
- `eventos_despachar_cron`
- `eventos_finalizar`
- `eventos_publicar`
- `eventos_receber`
- `eventos_reenfileirar`
- `eventos_reservar_lote`
- `execute_change`
- `forum_update_thread_stats`
- `generate_compliance_report`
- `generate_postmortem_from_gameday`
- `generate_postmortem_from_incident`
- `get_active_chaos_faults`
- `get_asset_summary`
- `get_bcp_summary`
- `get_change_summary`
- `get_creator_earnings`
- `get_cron_job_health`
- `get_current_oncall`
- `get_current_spend`
- `get_db_health_snapshot`
- `get_db_health_timeseries`
- `get_db_rollback_rate`
- `get_detector_slo_status`
- `get_edge_slo_summary`
- `get_embedding_coverage`
- `get_ir_summary`
- `get_knowledge_graph_health`
- `get_masked_secrets`
- `get_mfa_enforcement_status`
- `get_my_2fa_status`
- `get_oncall_with_contacts`
- `get_partition_health_snapshot`
- `get_pending_invites_for_email`
- `get_pentest_summary`
- `get_risk_summary`
- `get_rollback_rate_per_min`
- `get_secrets_status_summary`
- `get_slo_summary`
- `get_slow_query_alerts_history`
- `get_synthetic_summary`
- `get_tool_failure_summary`
- `get_user_workspace_ids`
- `get_vendor_summary`
- `get_wal_generation_rate`
- `get_workspace_members_full`
- `handle_asset_audit`
- `handle_bcp_test_run`
- `handle_ir_tabletop`
- `handle_new_user`
- `handle_risk_review_event`
- `handle_secret_rotation_event`
- `handle_vendor_assessment`
- `hash_api_key_bcrypt`
- `hybrid_memory_search_notebook`
- `hybrid_search_notebook`
- `ia_credito_admin_da_plataforma`
- `ia_credito_avisar_dono`
- `ia_credito_avisar_gestor`
- `ia_credito_avisar_pessoa`
- `ia_credito_carteira_de`
- `ia_credito_carteira_de_rotina`
- `ia_credito_cota_do_colaborador`
- `ia_credito_cota_na_regra`
- `ia_credito_eu_promovi`
- `ia_credito_eu_vendo`
- `ia_credito_fracao_do_pedido`
- `ia_credito_lancar`
- `ia_credito_lancar_com_autor`
- `ia_credito_logins_da_carteira`
- `ia_credito_minhas_carteiras`
- `ia_credito_papel_recente`
- `ia_credito_portao`
- `ia_credito_renovar_carteira`
- `ia_credito_retirar`
- `ia_credito_tem_papel`
- `ia_credito_ve_painel`
- `ia_creditos_ajustar`
- `ia_creditos_autorizar`
- `ia_creditos_consumir`
- `ia_creditos_decidir_pedido`
- `ia_creditos_definir_papel`
- `ia_creditos_meus`
- `ia_creditos_painel`
- `ia_creditos_pedir_extra`
- `ia_creditos_processar_evento`
- `ia_creditos_processar_inbox`
- `ia_creditos_registrar`
- `ia_creditos_renovar_mensal`
- `ia_creditos_salvar_regra`
- `increment_skill_installs`
- `increment_webhook_counter`
- `insert_audit_log`
- `invite_workspace_member`
- `is_mfa_valid_for_role`
- `is_platform_admin`
- `is_user_locked_out`
- `is_workspace_admin`
- `kb_article_create_version`
- `learn_agent_skill`
- `lgpd_apply_retention_policies`
- `lgpd_check_sar_deadlines`
- `lgpd_send_review_reminders`
- `log_audit_entry`
- `log_ingestion_event`
- `make_audit_log_immutable`
- `mark_secret_retired`
- `mark_vulnerability_fixed`
- `memory_relevance`
- `notify_slack_on_agent_run`
- `offboard_vendor`
- `pg_net_schema`
- `pg_net_smoke_post`
- `pg_net_smoke_response`
- `promote_experiment_winner`
- `prune_db_health_samples`
- `prune_perf_snapshots`
- `prune_traces_retention`
- `prune_wal_snapshots`
- `publish_compliance_report`
- `publish_postmortem`
- `purchase_skill`
- `purge_crm_cadence_runs`
- `purge_edge_invocations`
- `purge_removed_template_skill_links`
- `purge_stale_harvest_checkpoints`
- `purge_telemetry`
- `rag_embed_pending_chunks`
- `rag_embed_pending_memories`
- `reactivate_vendor`
- `read_skillbook`
- `recalc_skill_rating`
- `recompute_memory_tier`
- `record_agent_skill_outcome`
- `record_auth_attempt`
- `record_bcp_test`
- `record_dr_step`
- `record_game_day_event`
- `record_pentest_finding`
- `record_secret_rotation`
- `record_vulnerability`
- `refresh_agent_daily_metrics`
- `refresh_knowledge_graph_health`
- `refresh_secrets_status`
- `register_asset`
- `register_business_system`
- `register_managed_secret`
- `register_risk`
- `register_vendor`
- `registrar_evento_seguranca`
- `reset_embedding_dead_letter`
- `reset_workspace_budget`
- `review_risk`
- `rollback_change`
- `rotate_cron_token`
- `rotate_workspace_secret`
- `run_pg_net_smoke_test`
- `run_prune_traces_retention_monitored`
- `run_purge_template_skill_links_monitored`
- `sample_rollback_stats`
- `sample_wal_stats`
- `search_context_l0`
- `set_my_consent`
- `set_perf_baseline`
- `set_role_permission`
- `slack_cleanup_dedupe`
- `smoke_test_connections_saturation`
- `smoke_test_health_alerts`
- `smoke_test_wal_growth`
- `snapshot_note_version`
- `start_dr_drill`
- `start_game_day`
- `submit_change_request`
- `suspend_vendor`
- `template_skill_links_set_actor`
- `test_partition_automation`
- `totp_matches`
- `touch_memory`
- `trg_openclaw_whatsapp_autoreply`
- `update_budget_on_usage`
- `update_incident_run`
- `update_pentest_finding_status`
- `user_has_permission`
- `validate_oncall_workspace_consistency`
- `validate_table_names_for_drill`
- `vault_caller_can_read`
- `vault_caller_can_write`
- `vault_caller_manages_a_workspace`
- `vault_create_credential`
- `vault_read_credential`
- `vault_update_credential`
- `verify_api_key`
- `verify_api_key_bcrypt`
- `verify_cron_token`
- `verify_my_2fa`
- `verify_my_2fa_or_backup`
- `webhook_rotate_secret`
- `workspace_secret_value`

## Edge functions públicas (sem JWT — qualquer um chama)

- `openclaw-webhook`
- `whatsapp-router`
- `rag-embed-backfill`
- `slack-events-webhook`
- `widget-proxy`
- `whatsapp-webhook`
- `webhook-receiver`
- `cron-executor`
- `slack-dlq-retry`
- `slack-agent-notify`
- `eventos-inbox`
- `ia-carteira`
- `eventos-despachante`

## Rotas protegidas no front

| Rota | Guard | Roles | Arquivo |
|---|---|---|---|
| /admin | ProtectedRoute |  | `src/App.tsx` |
| /app | ProtectedRoute |  | `scripts/ai-context/gerar.unit.mjs` |
| /approvals | ProtectedRoute |  | `src/App.tsx` |
| /billing | ProtectedRoute |  | `src/App.tsx` |
| /browser-agent | ProtectedRoute |  | `src/App.tsx` |
| /budgets | ProtectedRoute |  | `src/App.tsx` |
| /canary | ProtectedRoute |  | `src/App.tsx` |
| /code-interpreter | ProtectedRoute |  | `src/App.tsx` |
| /compliance-frameworks | ProtectedRoute |  | `src/App.tsx` |
| /compliance-reports | ProtectedRoute |  | `src/App.tsx` |
| /computer-use | ProtectedRoute |  | `src/App.tsx` |
| /creator-payouts | ProtectedRoute |  | `src/App.tsx` |
| /deployments | ProtectedRoute |  | `src/App.tsx` |
| /governance | ProtectedRoute |  | `src/App.tsx` |
| /governance/freeze-windows | ProtectedRoute |  | `src/App.tsx` |
| /lgpd | ProtectedRoute |  | `src/App.tsx` |
| /lgpd-governanca | ProtectedRoute |  | `src/App.tsx` |
| /observability/chaos | ProtectedRoute |  | `src/App.tsx` |
| /observability/dr-drills | ProtectedRoute |  | `src/App.tsx` |
| /rbac/permissions | ProtectedRoute |  | `src/App.tsx` |
| /rbac/roles | ProtectedRoute |  | `src/App.tsx` |
| /rbac/roles/:roleKey | ProtectedRoute |  | `src/App.tsx` |
| /residency | ProtectedRoute |  | `src/App.tsx` |
| /security | ProtectedRoute |  | `src/App.tsx` |
| /security/assets | ProtectedRoute |  | `src/App.tsx` |
| /security/bcp | ProtectedRoute |  | `src/App.tsx` |
| /security/bcp-tests | ProtectedRoute |  | `src/App.tsx` |
| /security/changes | ProtectedRoute |  | `src/App.tsx` |
| /security/forensic-snapshots | ProtectedRoute |  | `src/App.tsx` |
| /security/ip-whitelist | ProtectedRoute |  | `src/App.tsx` |
| /security/ir | ProtectedRoute |  | `src/App.tsx` |
| /security/pentest-findings | ProtectedRoute |  | `src/App.tsx` |
| /security/pentests | ProtectedRoute |  | `src/App.tsx` |
| /security/performance | ProtectedRoute |  | `src/App.tsx` |
| /security/risks | ProtectedRoute |  | `src/App.tsx` |
| /security/sbom | ProtectedRoute |  | `src/App.tsx` |
| /security/secrets-rotation | ProtectedRoute |  | `src/App.tsx` |
| /security/vendors | ProtectedRoute |  | `src/App.tsx` |
| /security/vulnerabilities | ProtectedRoute |  | `src/App.tsx` |
| /settings | ProtectedRoute |  | `src/App.tsx` |
| /settings | ProtectedRoute |  | `src/components/rbac/ProtectedRoute.tsx` |
| /settings/budget | ProtectedRoute |  | `src/App.tsx` |
| /settings/creditos-ia | ProtectedRoute |  | `src/App.tsx` |
| /settings/slack | ProtectedRoute |  | `src/App.tsx` |
| /skills/harvest | ProtectedRoute |  | `src/App.tsx` |
| /sso | ProtectedRoute |  | `src/App.tsx` |
| /team | ProtectedRoute |  | `src/App.tsx` |

Guards usados: Protected, ProtectedRoute

Middleware matcher (Next.js): nenhum

## Grants / Revokes (agrupados por role e privilégio)

| Ação | Para/De | Privilégios | Objetos |
|---|---|---|---|
| grant | anon, authenticated | execute | `check_auth_security`, `is_user_locked_out`, `record_auth_attempt` |
| grant | anon, authenticated | select | `forum_threads_public`, `forum_posts_public`, `forum_threads_public`, `forum_posts_public` |
| grant | anon, authenticated, service_role | execute | `check_rate_limit`, `is_user_locked_out`, `check_rate_limit` |
| grant | authenticated | delete | `webhook_endpoints` |
| grant | authenticated | execute | `get_user_workspace_ids`, `get_slo_summary`, `get_workspace_members_full`, `get_oncall_with_contacts`, `get_my_2fa_status`, `get_pending_invites_for_email`, `invite_workspace_member`, `get_wal_generation_rate`, `get_cron_job_health`, `get_embedding_coverage`, `get_embedding_coverage`, `reset_embedding_dead_letter`, `get_db_health_snapshot`, `get_db_health_snapshot`, `get_db_health_snapshot` … +48 |
| grant | authenticated | select | `audit_log_safe`, `audit_log_safe`, `workspace_members_safe`, `workspace_members_directory`, `workspace_members_safe`, `workspace_members_safe`, `workspace_members_safe`, `slo_metrics_hourly`, `slo_metrics_hourly`, `workspace_members_safe`, `workspace_members_safe`, `oncall_schedule_safe`, `workspace_members_safe`, `workspace_members_directory`, `oncall_schedule_safe` … +49 |
| grant | authenticated | select, insert, update | `citation_telemetry`, `skill_reclassification_reviews` |
| grant | authenticated | select, insert, update, delete | `user_research_configs`, `mcp_servers`, `openclaw_deployments`, `openclaw_whatsapp_instances`, `openclaw_whatsapp_messages`, `slack_workspace_config`, `slack_channel_routes`, `slack_agent_notifications`, `slack_rag_sources`, `slack_bot_bindings`, `document_ingestions`, `collections`, `notebook_notes`, `knowledge_links`, `notebook_podcasts` … +23 |
| grant | authenticated, anon | select | `forum_threads_safe`, `forum_posts_safe`, `forum_threads_safe`, `forum_posts_safe`, `forum_threads_public`, `forum_posts_public`, `forum_threads_safe`, `forum_posts_safe` |
| grant | authenticated, service_role | execute | `is_user_locked_out`, `is_mfa_valid_for_role`, `increment_webhook_counter`, `get_db_rollback_rate`, `get_rollback_rate_per_min`, `get_slo_summary`, `get_slo_summary`, `memory_relevance`, `touch_memory`, `get_knowledge_graph_health`, `hybrid_memory_search`, `hybrid_memory_search`, `is_workspace_admin`, `touch_memory`, `get_slow_query_alerts_history` … +93 |
| grant | authenticated, service_role | select | `agent_daily_metrics`, `agent_daily_metrics`, `agent_daily_metrics`, `edge_function_slo`, `evento_fila_saude`, `audit_log_safe`, `audit_log_safe` |
| grant | postgres | execute | `_fase8_snapshot_as`, `_fase8_snapshot_as` |
| grant | postgres, service_role | execute | `handle_new_user` |
| grant | service_role | all | `retention_job_runs`, `pg_net_smoke_runs`, `user_research_configs`, `mcp_servers`, `openclaw_deployments`, `openclaw_whatsapp_instances`, `openclaw_whatsapp_messages`, `openclaw_events`, `openclaw_agent_templates`, `slack_workspace_config`, `slack_channel_routes`, `slack_event_dedupe`, `slack_user_cache`, `slack_agent_notifications`, `slack_rag_sources` … +68 |
| grant | service_role | execute | `cleanup_rate_limit_entries`, `increment_webhook_counter`, `prune_traces_retention`, `prune_traces_retention`, `run_prune_traces_retention_monitored`, `check_retention_job_health`, `pg_net_schema`, `pg_net_smoke_post`, `pg_net_smoke_response`, `pg_net_smoke_post`, `pg_net_smoke_response`, `run_pg_net_smoke_test`, `refresh_agent_daily_metrics`, `refresh_agent_daily_metrics`, `internal.ensure_monthly_partitions` … +138 |
| grant | service_role | insert, update, delete | `platform_admins` |
| grant | service_role | select | `agent_daily_metrics`, `internal.agent_daily_metrics`, `llm_cost_by_caller`, `knowledge_graph_health`, `internal.agent_daily_metrics`, `llm_cost_by_caller`, `slack_dispatch_health`, `knowledge_graph_health`, `llm_cost_by_caller`, `slack_dispatch_health`, `platform_admins`, `ia_credito_saldo`, `ia_credito_papel` |
| grant | service_role | select, insert | `ia_parametro` |
| grant | service_role | select, insert, update | `ia_parametro_estado` |
| grant | service_role | update, delete | `audit_log` |
| grant | service_role | usage, select | `ia_parametro_id_seq` |
| grant | service_role, authenticated | execute | `ia_credito_portao`, `ia_creditos_consumir`, `ia_credito_autorizado` |
| grant | supabase_admin | execute | `public` |
| revoke | PUBLIC | all | `prune_traces_retention`, `pg_net_schema`, `pg_net_smoke_post`, `pg_net_smoke_response`, `internal.check_partition_health`, `get_db_rollback_rate`, `knowledge_graph_health`, `hybrid_memory_search`, `get_embedding_coverage`, `get_embedding_coverage`, `reset_embedding_dead_letter`, `claim_due_cadence_enrollments`, `internal.cron_tokens`, `decide_skill_reclassification`, `apply_skill_description` … +13 |
| revoke | PUBLIC | execute | `get_user_workspace_ids`, `is_user_locked_out`, `is_mfa_valid_for_role`, `validate_oncall_workspace_consistency`, `memory_relevance`, `touch_memory`, `get_knowledge_graph_health`, `hybrid_memory_search`, `get_user_workspace_ids`, `is_workspace_admin`, `get_knowledge_graph_health`, `is_user_locked_out`, `refresh_secrets_status`, `record_auth_attempt`, `is_workspace_admin` |
| revoke | PUBLIC, anon | all | `get_slo_summary`, `get_slo_summary`, `get_db_health_snapshot`, `get_db_health_snapshot`, `get_db_health_timeseries`, `get_detector_slo_status`, `get_partition_health_snapshot`, `match_documents`, `get_chunk_embedding_coverage`, `hybrid_memory_search_notebook`, `hybrid_search_notebook`, `enable_my_2fa`, `disable_my_2fa`, `verify_my_2fa`, `is_mfa_valid_for_role` … +31 |
| revoke | PUBLIC, anon | execute | `get_db_health_snapshot`, `get_slow_query_alerts_history`, `get_db_health_snapshot`, `get_vendor_summary`, `get_asset_summary`, `get_bcp_summary`, `get_change_summary`, `get_ir_summary`, `get_secrets_status_summary`, `get_user_workspace_ids`, `is_workspace_admin`, `is_workspace_admin`, `compute_cost_baselines`, `detect_cost_anomalies`, `assign_variant` … +28 |
| revoke | PUBLIC, anon, authenticated | all | `run_prune_traces_retention_monitored`, `check_retention_job_health`, `internal.check_partition_health`, `trg_openclaw_whatsapp_autoreply`, `knowledge_graph_health`, `internal.cleanup_slack_ephemeral`, `_fase8_snapshot_as`, `internal.db_health_samples`, `internal.capture_db_health_sample`, `internal.prune_db_health_samples`, `internal.detect_health_trend_and_alert`, `internal.smoke_test_health_alerts`, `internal.smoke_test_wal_growth`, `internal.smoke_test_connections_saturation`, `internal.detector_slo_state` … +60 |
| revoke | PUBLIC, anon, authenticated | execute | `prune_traces_retention`, `pg_net_smoke_post`, `pg_net_smoke_response`, `run_pg_net_smoke_test`, `get_cron_job_health`, `get_db_rollback_rate`, `get_rollback_rate_per_min`, `get_wal_generation_rate`, `internal.test_partition_automation`, `detect_slow_queries_and_alert`, `internal.detect_slo_breach_and_alert`, `collections_fill_workspace`, `explain_query_plan`, `log_ingestion_event`, `snapshot_note_version` … +34 |
| revoke | PUBLIC, anon, authenticated, service_role | all | `internal.smoke_test_connections_saturation`, `internal.smoke_test_wal_growth`, `is_platform_admin`, `auto_assign_admin_role`, `check_rate_limit_shared`, `get_slo_summary`, `is_workspace_admin`, `log_audit_entry`, `promote_experiment_winner`, `read_skillbook`, `rotate_workspace_secret`, `workspace_secret_value`, `eventos_despachar_cron`, `claim_due_cadence_enrollments`, `audit_trigger_fn` … +20 |
| revoke | PUBLIC, authenticated | execute | `recompute_memory_tier`, `refresh_knowledge_graph_health` |
| revoke | PUBLIC, authenticated, anon | execute | `internal.slack_cleanup_dedupe` |
| revoke | anon | all | `get_slow_query_alerts_history`, `explain_query_plan`, `claim_due_cadence_enrollments`, `get_partition_health_snapshot`, `get_cron_job_health`, `get_wal_generation_rate`, `chat_threads`, `chat_messages`, `registrar_evento_seguranca`, `webhook_endpoints`, `ia_credito_saldo`, `audit_log_safe` |
| revoke | anon | execute | `validate_oncall_workspace_consistency`, `public`, `log_audit_entry`, `is_user_locked_out`, `refresh_secrets_status`, `log_audit_entry`, `set_role_permission` |
| revoke | anon | insert, update, delete | `compliance_frameworks` |
| revoke | anon | insert, update, delete, truncate | `rate_limit_entries` |
| revoke | anon, PUBLIC | execute | `get_embedding_coverage`, `get_knowledge_graph_health`, `hybrid_memory_search`, `hybrid_memory_search`, `reset_embedding_dead_letter`, `touch_memory`, `memory_relevance`, `is_workspace_admin`, `touch_memory` |
| revoke | anon, authenticated | all | `edge_invocations`, `edge_function_slo`, `evento_inbox`, `ia_credito_papel`, `ia_credito_acerto_de_venda` |
| revoke | anon, authenticated, PUBLIC | execute | `recompute_memory_tier`, `refresh_knowledge_graph_health` |
| revoke | authenticated | all | `claim_due_cadence_enrollments`, `webhook_endpoints` |
| revoke | authenticated | execute | `validate_oncall_workspace_consistency`, `refresh_secrets_status` |
| revoke | authenticated | insert, update, delete | `compliance_frameworks` |
| revoke | authenticated | update, delete | `audit_log` |
| revoke | authenticated, anon | all | `traces`, `spans` |
| revoke | public | all | `refresh_agent_daily_metrics`, `internal.capture_perf_snapshot`, `internal.set_perf_baseline`, `internal.detect_perf_regressions`, `internal.capture_perf_snapshot`, `internal.set_perf_baseline`, `internal.detect_perf_regressions`, `registrar_evento_seguranca` |
| revoke | public, anon | all | `get_cron_job_health` |
| revoke | public, anon, authenticated | all | `refresh_agent_daily_metrics`, `internal.ensure_monthly_partitions`, `internal.ensure_monthly_partitions`, `internal.drop_old_partitions`, `internal.cleanup_orphan_sessions`, `internal.purge_telemetry`, `internal.check_bloat_and_alert`, `internal.dispatch_security_alert_to_slack`, `internal.prune_perf_snapshots`, `internal.prune_wal_snapshots`, `internal.sample_rollback_stats`, `internal.sample_wal_stats`, `internal.purge_telemetry`, `refresh_agent_daily_metrics`, `internal.ensure_monthly_partitions` … +12 |
| revoke | public, anon, authenticated | execute | `create_partition_if_not_exists`, `cleanup_old_auth_attempts`, `increment_webhook_counter` |

## Riscos de acesso detectados

| Tabela | Problema | Arquivos |
|---|---|---|
| `agent_daily_metrics` | acessada do front (1 arquivo(s)) sem RLS (não encontrado) | `src/services/agentDailyMetricsService.ts` |
| `agents` | acessada do front (30 arquivo(s)) sem RLS (não encontrado) | `src/components/agent-builder/HandoffPanel.tsx`<br>`src/components/agents/VersionDiffDialog.tsx`<br>`src/components/agents/wizard/QuickCreateWizard.tsx`<br>`src/components/billing/CostOptimizationPanel.tsx`<br>… +26 |
| `audit_log_safe` | acessada do front (1 arquivo(s)) sem RLS (não encontrado) | `src/services/auditLogService.ts` |
| `compliance_controls` | front faz INSERT mas nenhuma política RLS permite INSERT → vai falhar/retornar vazio para usuários | `src/pages/ComplianceFrameworksPage.tsx` |
| `compliance_controls` | front faz DELETE mas nenhuma política RLS permite DELETE → vai falhar/retornar vazio para usuários | `src/pages/ComplianceFrameworksPage.tsx` |
| `compliance_frameworks` | front faz INSERT mas nenhuma política RLS permite INSERT → vai falhar/retornar vazio para usuários | `src/pages/ComplianceFrameworksPage.tsx` |
| `edge_function_slo` | acessada do front (1 arquivo(s)) sem RLS (não encontrado) | `src/lib/slo/sloService.ts` |
| `forum_posts_safe` | acessada do front (1 arquivo(s)) sem RLS (não encontrado) | `src/services/knowledgeManagementService.ts` |
| `forum_threads_safe` | acessada do front (1 arquivo(s)) sem RLS (não encontrado) | `src/services/knowledgeManagementService.ts` |
| `oncall_schedule_safe` | acessada do front (1 arquivo(s)) sem RLS (não encontrado) | `src/services/incidentService.ts` |
| `prompt_versions` | front faz UPDATE mas nenhuma política RLS permite UPDATE → vai falhar/retornar vazio para usuários | `src/services/promptVersionService.ts`<br>`src/stores/agentBuilderStore.ts` |
| `prompt_versions` | front faz DELETE mas nenhuma política RLS permite DELETE → vai falhar/retornar vazio para usuários | `src/services/promptVersionService.ts` |
| `usage_records_cost_safe` | acessada do front (1 arquivo(s)) sem RLS (não encontrado) | `src/services/billingService.ts` |
| `workspace_members_safe` | acessada do front (1 arquivo(s)) sem RLS (não encontrado) | `src/services/teamsService.ts` |

## Multi-tenancy

- Chave de tenant: **`workspace_id`** presente em 264 tabela(s): `agents`, `agent_usage`, `prompt_versions`, `notifications`, `user_roles`, `auth_attempts`, `chunks`, `vector_indexes`, `workspaces`, `workspace_members`, `knowledge_bases`, `agent_templates`, `evaluation_runs`, `workspace_secrets`, `oracle_history`, `collections`, `documents`, `tool_integrations`, `tool_policies`, `workflows`, `workflow_steps`, `evaluation_datasets`, `test_cases`, `environments`, `sessions`, `session_traces`, `guardrail_policies`, `alerts`, `usage_records`, `budgets`, `agent_memories`, `model_pricing`, `workflow_runs`, `workflow_step_runs`, `deploy_connections`, `alert_rules`, `prompt_ab_tests`, `consent_records`, `data_deletion_requests`, `agent_versions`, `finetune_jobs`, `hf_config`, `rate_limit_logs`, `api_keys`, `security_events`, `roles`, `permissions`, `role_permissions`, `agent_permissions`, `mcp_servers`, `agent_skills`, `skill_registry`, `agent_installed_skills`, `workflow_executions`, `workflow_checkpoints`, `workflow_handoffs`, `cron_schedules`, `cron_schedule_executions`, `webhook_endpoints`, `webhook_events`, `dead_letter_queue`, `credential_vault`, `credential_audit_logs`, `notification_templates`, `automation_templates`, `installed_templates`, `execution_history`, `connector_registry`, `connector_instances`, `task_queues`, `queue_items`, `batch_jobs`, `agent_routing_config`, `bitrix24_webhook_events`, `whatsapp_webhook_events`, `ip_whitelist`, `geo_allowed_countries`, `access_blocked_log`, `help_centers`, `kb_articles`, `kb_article_versions`, `kb_translations`, `kb_query_gaps`, `forum_threads`, `forum_posts`, `automation_rules`, `automation_logs`, `agent_experiments`, `agent_experiment_runs`, `agent_eval_datasets`, `agent_eval_runs`, `agent_eval_results`, `agent_workflows`, `agent_workflow_runs`, `replay_forks`, `code_executions`, `skill_marketplace_meta`, `skill_purchases`, `skill_reviews`, `creator_payouts`, `prompt_experiments`, `prompt_experiment_runs`, `voice_sessions`, `browser_sessions`, `agent_graphs`, `graph_executions`, `chaos_experiments`, `synthetic_checks`, `synthetic_results`, `cost_baselines`, `cost_alerts`, `workspace_budgets`, `budget_events`, `game_days`, `incident_playbooks`, `incident_runs`, `oncall_schedule`, `dr_drills`, `dr_snapshots`, `dr_restore_logs`, `postmortems`, `postmortem_action_items`, `compliance_frameworks`, `compliance_controls`, `compliance_reports`, `compliance_evidence`, `sbom_snapshots`, `sbom_components`, `vulnerability_findings`, `managed_secrets`, `pentest_engagements`, `pentest_findings`, `risk_register`, `vendors`, `vendor_assessments`, `vendor_documents`, `business_systems`, `bcp_test_runs`, `change_requests`, `change_approvals`, `freeze_windows`, `ir_playbooks`, `ir_playbook_steps`, `ir_tabletop_exercises`, `assets`, `asset_audits`, `workspace_member_emails`, `oncall_schedule_emails`, `knowledge_entities`, `knowledge_relations`, `agent_memories_v2`, `entity_resolution_logs`, `audit_log`, `agent_traces`, `audit_log_v2`, `trace_events_v2`, `idempotency_keys`, `audit_events`, `security_alerts`, `retention_job_runs`, `user_research_configs`, `openclaw_deployments`, `openclaw_whatsapp_instances`, `openclaw_whatsapp_messages`, `openclaw_events`, `openclaw_agent_templates`, `slack_workspace_config`, `slack_channel_routes`, `slack_user_cache`, `slack_agent_notifications`, `slack_rag_sources`, `slack_bot_bindings`, `slack_dispatch_dlq`, `document_ingestions`, `citation_telemetry`, `notebook_notes`, `knowledge_links`, `notebook_podcasts`, `notebook_canvases`, `notebook_note_templates`, `notebook_note_versions`, `data_subject_requests`, `data_processing_register`, `personal_data_inventory`, `data_breach_log`, `lgpd_settings`, `data_retention_policies`, `account_lockouts`, `ip_rate_limits`, `crm_companies`, `crm_contacts`, `crm_pipelines`, `crm_stages`, `crm_deals`, `crm_activities`, `crm_icp_profiles`, `crm_cadences`, `crm_cadence_steps`, `crm_cadence_enrollments`, `crm_cadence_runs`, `webhook_delivery_logs`, `eval_runs`, `traces`, `spans`, `skill_harvest_candidates`, `template_skill_links`, `chat_threads`, `chat_messages`, `skill_harvest_checkpoints`, `forensic_snapshots`, `mcp_tools`, `agent_sandbox_configs`, `edge_invocations`, `crm_events`, `agent_configs`, `audit_log_old`, `audit_log_v2_2026_09`, `audit_log_v2_2026_10`, `audit_log_v2_2026_11`, `audit_log_v2_2026_12`, `audit_log_v2_2027_01`, `audit_log_v2_2027_02`, `audit_log_v2_2027_03`, `audit_log_v2_2027_04`, `audit_log_v2_2027_05`, `audit_log_v2_2027_06`, `audit_log_v2_2027_07`, `audit_log_v2_2027_08`, `audit_log_v2_2027_09`, `audit_log_v2_2027_10`, `audit_log_v2_2027_11`, `audit_log_v2_2027_12`, `bitrix`, `skill_harvest_runs_old`, `skill_reclassification_reviews_old`, `skill_registry_old`, `trace_events_v2_2026_09`, `trace_events_v2_2026_10`, `trace_events_v2_2026_11`, `trace_events_v2_2026_12`, `trace_events_v2_2027_01`, `trace_events_v2_2027_02`, `trace_events_v2_2027_03`, `trace_events_v2_2027_04`, `trace_events_v2_2027_05`, `trace_events_v2_2027_06`, `trace_events_v2_2027_07`, `trace_events_v2_2027_08`, `trace_events_v2_2027_09`, `trace_events_v2_2027_10`, `trace_events_v2_2027_11`, `trace_events_v2_2027_12`, `user_filter_preferences_old`, `audit_log_safe`, `knowledge_graph_health`, `knowledge_graph_health_v`, `llm_cost_by_caller`, `oncall_schedule_safe`, `slack_dispatch_health`, `slack_dlq_stats`, `usage_records_cost_safe`, `workspace_members_directory`, `workspace_members_public`, `workspace_members_safe`
- Cobertura: 82% das tabelas. Tabelas SEM a chave (verificar isolamento): `trace_events`, `rate_limit_entries`, `user_2fa`, `game_day_events`, `game_day_scorecards`, `secret_rotation_events`, `risk_review_events`, `user_filter_preferences`, `restore_field_presets`, `pg_net_smoke_runs`, `internal.index_usage_snapshots`, `internal.query_stats_snapshots`, `internal.table_activity_snapshots`, `internal.query_perf_baseline`, `internal.query_perf_snapshots`, `internal.rollback_snapshots`, `internal.wal_snapshots`, `slack_event_dedupe`, `internal.db_health_samples`, `internal.detector_slo_state`, `document_ingestion_events`, `internal.cron_tokens`, `internal.partitioned_families`, `skill_harvest_runs`, `skill_reclassification_reviews`, `agent_traces_v2`, `platform_admins`, `rate_limit_hits`, `datahub_sync_state`, `evento_inbox`, `ia_credito_colaborador`, `ia_credito_regra`, `ia_credito_lancamento`, `ia_credito_pedido_extra`, `ia_credito_evento_processado`, `semantic_dictionary`, `evento_destino`, `evento_outbox`, `evento_entrega`, `ia_credito_papel`, `ia_credito_acerto_de_venda`, `agent_daily_metrics`, `agent_memories_v`, `agent_traces_v`, `edge_function_slo`, `forum_posts_public`, `forum_posts_safe`, `forum_threads_public`, `forum_threads_safe`, `skill_registry_safe`, `slo_metrics_hourly`, `trace_events_v`

## Soft delete (registros 'apagados' continuam na tabela — filtre!)

| Tabela | Coluna |
|---|---|
| `prompt_versions` | `is_active` |
| `chunks` | `is_active` |
| `workspaces` | `is_active` |
| `budgets` | `is_active` |
| `api_keys` | `is_active` |
| `roles` | `is_active` |
| `mcp_servers` | `is_active` |
| `cron_schedules` | `is_active` |
| `notification_templates` | `is_active` |
| `automation_templates` | `is_active` |
| `ip_whitelist` | `is_active` |
| `automation_rules` | `is_active` |
| `slack_workspace_config` | `is_active` |
| `data_retention_policies` | `is_active` |
| `crm_companies` | `deleted_at` |
| `crm_contacts` | `deleted_at` |
| `crm_pipelines` | `deleted_at` |
| `crm_stages` | `deleted_at` |
| `crm_deals` | `deleted_at` |
| `crm_activities` | `deleted_at` |
| `crm_icp_profiles` | `deleted_at` |
| `crm_cadences` | `is_active` |
| `crm_cadences` | `deleted_at` |
| `template_skill_links` | `deleted_at` |
| `mcp_tools` | `is_active` |
| `ia_credito_colaborador` | `ativo` |
| `evento_destino` | `ativo` |

## Auditoria (colunas de rastreio)

| Tabela | Colunas |
|---|---|
| `agents` | `created_at`, `updated_at` |
| `agent_usage` | `created_at`, `updated_at` |
| `prompt_versions` | `created_at`, `updated_at` |
| `notifications` | `created_at`, `updated_at` |
| `user_roles` | `created_at`, `updated_at` |
| `auth_attempts` | `created_at`, `updated_at` |
| `chunks` | `created_at`, `updated_at` |
| `vector_indexes` | `created_at`, `updated_at` |
| `workspaces` | `created_at`, `updated_at` |
| `workspace_members` | `created_at`, `updated_at` |
| `knowledge_bases` | `created_at`, `created_by`, `updated_at` |
| `agent_templates` | `created_at`, `created_by`, `updated_at` |
| `evaluation_runs` | `created_at`, `updated_at` |
| `workspace_secrets` | `created_at`, `updated_at` |
| `oracle_history` | `created_at`, `updated_at` |
| `collections` | `created_at`, `updated_at` |
| `documents` | `created_at`, `updated_at` |
| `tool_integrations` | `created_at`, `updated_at` |
| `tool_policies` | `created_at`, `updated_at` |
| `workflows` | `created_at`, `created_by`, `updated_at` |
| `workflow_steps` | `created_at`, `updated_at` |
| `evaluation_datasets` | `created_at`, `updated_at` |
| `test_cases` | `created_at`, `updated_at` |
| `environments` | `created_at`, `updated_at` |
| `sessions` | `created_at`, `updated_at` |
| `session_traces` | `created_at`, `updated_at` |
| `trace_events` | `created_at` |
| `guardrail_policies` | `created_at`, `updated_at` |
| `alerts` | `created_at`, `updated_at` |
| `usage_records` | `created_at`, `updated_at` |
| `budgets` | `created_at`, `updated_at` |
| `agent_memories` | `created_at`, `updated_at` |
| `model_pricing` | `created_at`, `updated_at` |
| `workflow_runs` | `created_at`, `updated_at` |
| `workflow_step_runs` | `created_at`, `updated_at` |
| `deploy_connections` | `created_at`, `updated_at` |
| `alert_rules` | `created_at`, `updated_at` |
| `prompt_ab_tests` | `created_at`, `updated_at` |
| `consent_records` | `created_at`, `updated_at` |
| `data_deletion_requests` | `created_at`, `updated_at` |
| `agent_versions` | `created_at`, `created_by`, `updated_at` |
| `finetune_jobs` | `created_at`, `updated_at` |
| `hf_config` | `created_at`, `updated_at` |
| `rate_limit_logs` | `created_at`, `updated_at` |
| `api_keys` | `created_at`, `created_by`, `updated_at` |
| `security_events` | `created_at` |
| `roles` | `created_at`, `updated_at` |
| `permissions` | `created_at`, `updated_at` |
| `role_permissions` | `created_at`, `updated_at` |
| `agent_permissions` | `created_at`, `updated_at` |
| `mcp_servers` | `created_at`, `created_by`, `updated_at` |
| `agent_skills` | `created_at`, `updated_at` |
| `skill_registry` | `created_at`, `created_by`, `updated_at` |
| `agent_installed_skills` | `created_at`, `updated_at` |
| `workflow_executions` | `created_at`, `updated_at` |
| `workflow_checkpoints` | `created_at`, `updated_at` |
| `workflow_handoffs` | `created_at`, `updated_at` |
| `cron_schedules` | `created_at`, `created_by`, `updated_at` |
| `cron_schedule_executions` | `created_at`, `updated_at` |
| `webhook_endpoints` | `created_at`, `created_by`, `updated_at` |
| `webhook_events` | `created_at` |
| `dead_letter_queue` | `created_at`, `updated_at` |
| `credential_vault` | `created_at`, `created_by`, `updated_at` |
| `credential_audit_logs` | `created_at`, `updated_at` |
| `notification_templates` | `created_at`, `updated_at` |
| `automation_templates` | `created_at`, `updated_at` |
| `installed_templates` | `created_at`, `updated_at` |
| `execution_history` | `created_at`, `created_by`, `updated_at` |
| `connector_registry` | `created_at`, `updated_at` |
| `connector_instances` | `created_at`, `created_by`, `updated_at` |
| `task_queues` | `created_at`, `updated_at` |
| `queue_items` | `created_at`, `updated_at` |
| `batch_jobs` | `created_at`, `created_by`, `updated_at` |
| `agent_routing_config` | `created_at`, `created_by`, `updated_at` |
| `bitrix24_webhook_events` | `created_at` |
| `whatsapp_webhook_events` | `created_at` |
| `rate_limit_entries` | `created_at` |
| `user_2fa` | `created_at`, `updated_at` |
| `ip_whitelist` | `created_at`, `created_by`, `updated_at` |
| `geo_allowed_countries` | `created_at`, `created_by`, `updated_at` |
| `access_blocked_log` | `created_at`, `updated_at` |
| `help_centers` | `created_at`, `updated_at` |
| `kb_articles` | `created_at`, `updated_at` |
| `kb_article_versions` | `created_at`, `updated_at` |
| `kb_translations` | `created_at`, `updated_at` |
| `kb_query_gaps` | `created_at`, `updated_at` |
| `forum_threads` | `created_at`, `updated_at` |
| `forum_posts` | `created_at`, `updated_at` |
| `automation_rules` | `created_at`, `created_by`, `updated_at` |
| `automation_logs` | `created_at`, `updated_at` |
| `agent_experiments` | `created_at`, `created_by`, `updated_at` |
| `agent_experiment_runs` | `created_at`, `created_by`, `updated_at` |
| `agent_eval_datasets` | `created_at`, `created_by`, `updated_at` |
| `agent_eval_runs` | `created_at`, `created_by`, `updated_at` |
| `agent_eval_results` | `created_at`, `updated_at` |
| `agent_workflows` | `created_at`, `created_by`, `updated_at` |
| `agent_workflow_runs` | `created_at`, `created_by`, `updated_at` |
| `replay_forks` | `created_at`, `updated_at` |
| `code_executions` | `created_at`, `updated_at` |
| `skill_marketplace_meta` | `created_at`, `updated_at` |
| `skill_purchases` | `created_at`, `updated_at` |
| `skill_reviews` | `created_at`, `updated_at` |
| `creator_payouts` | `created_at`, `updated_at` |
| `prompt_experiments` | `created_at`, `created_by`, `updated_at` |
| `prompt_experiment_runs` | `created_at`, `updated_at` |
| `voice_sessions` | `created_at`, `updated_at` |
| `browser_sessions` | `created_at`, `updated_at` |
| `agent_graphs` | `created_at`, `created_by`, `updated_at` |
| `graph_executions` | `created_at`, `updated_at` |
| `chaos_experiments` | `created_at`, `created_by`, `updated_at` |
| `synthetic_checks` | `created_at`, `created_by`, `updated_at` |
| `synthetic_results` | `created_at`, `updated_at` |
| `cost_baselines` | `created_at`, `updated_at` |
| `cost_alerts` | `created_at`, `updated_at` |
| `workspace_budgets` | `created_at`, `created_by`, `updated_at` |
| `game_days` | `created_at`, `updated_at` |
| `game_day_scorecards` | `created_at`, `created_by` |
| `incident_playbooks` | `created_at`, `created_by`, `updated_at` |
| `incident_runs` | `created_at`, `updated_at` |
| `oncall_schedule` | `created_at`, `created_by`, `updated_at` |
| `dr_drills` | `created_at`, `created_by`, `updated_at` |
| `dr_snapshots` | `created_at`, `updated_at` |
| `dr_restore_logs` | `created_at`, `updated_at` |
| `postmortems` | `created_at`, `updated_at` |
| `postmortem_action_items` | `created_at`, `updated_at` |
| `compliance_frameworks` | `created_at`, `updated_at` |
| `compliance_controls` | `created_at`, `updated_at` |
| `compliance_reports` | `created_at`, `updated_at` |
| `compliance_evidence` | `created_at`, `updated_at` |
| `sbom_snapshots` | `created_at`, `updated_at` |
| `sbom_components` | `created_at`, `updated_at` |
| `vulnerability_findings` | `created_at`, `updated_at` |
| `managed_secrets` | `created_at`, `created_by`, `updated_at` |
| `secret_rotation_events` | `created_at` |
| `pentest_engagements` | `created_at`, `created_by`, `updated_at` |
| `pentest_findings` | `created_at`, `created_by`, `updated_at` |
| `risk_register` | `created_at`, `created_by`, `updated_at` |
| `vendors` | `created_at`, `created_by`, `updated_at` |
| `vendor_assessments` | `created_at`, `updated_at` |
| `vendor_documents` | `created_at`, `updated_at` |
| `business_systems` | `created_at`, `created_by`, `updated_at` |
| `bcp_test_runs` | `created_at`, `updated_at` |
| `change_requests` | `created_at`, `updated_at` |
| `change_approvals` | `created_at`, `updated_at` |
| `freeze_windows` | `created_at`, `created_by`, `updated_at` |
| `ir_playbooks` | `created_at`, `created_by`, `updated_at` |
| `ir_playbook_steps` | `created_at`, `updated_at` |
| `ir_tabletop_exercises` | `created_at`, `created_by`, `updated_at` |
| `assets` | `created_at`, `created_by`, `updated_at` |
| `asset_audits` | `created_at`, `updated_at` |
| `workspace_member_emails` | `updated_at` |
| `oncall_schedule_emails` | `created_at`, `updated_at` |
| `user_filter_preferences` | `created_at`, `updated_at` |
| `restore_field_presets` | `created_at`, `updated_at` |
| `knowledge_entities` | `created_at`, `updated_at` |
| `knowledge_relations` | `created_at`, `updated_at` |
| `agent_memories_v2` | `created_at` |
| `entity_resolution_logs` | `created_at`, `updated_at` |
| `audit_log` | `created_at` |
| `agent_traces` | `created_at`, `updated_at` |
| `audit_log_v2` | `created_at` |
| `trace_events_v2` | `created_at` |
| `idempotency_keys` | `created_at`, `updated_at` |
| `audit_events` | `created_at` |
| `security_alerts` | `created_at`, `updated_at` |
| `retention_job_runs` | `created_at`, `updated_at` |
| `user_research_configs` | `created_at`, `updated_at` |
| `openclaw_deployments` | `created_at`, `updated_at` |
| `openclaw_whatsapp_instances` | `created_at`, `updated_at` |
| `openclaw_whatsapp_messages` | `created_at`, `updated_at` |
| `openclaw_events` | `created_at` |
| `openclaw_agent_templates` | `created_at`, `updated_at` |
| `slack_workspace_config` | `created_at`, `updated_at` |
| `slack_channel_routes` | `created_at`, `created_by`, `updated_at` |
| `slack_user_cache` | `created_at`, `updated_at` |
| `slack_agent_notifications` | `created_at`, `updated_at` |
| `slack_rag_sources` | `created_at`, `updated_at` |
| `slack_bot_bindings` | `created_at`, `updated_at` |
| `slack_dispatch_dlq` | `created_at`, `updated_at` |
| `internal.detector_slo_state` | `updated_at` |
| `document_ingestions` | `created_at`, `updated_at` |
| `citation_telemetry` | `created_at`, `updated_at` |
| `document_ingestion_events` | `created_at` |
| `notebook_notes` | `created_at`, `created_by`, `updated_at` |
| `knowledge_links` | `created_at`, `created_by`, `updated_at` |
| `notebook_podcasts` | `created_at`, `created_by`, `updated_at` |
| `notebook_canvases` | `created_at`, `created_by`, `updated_at` |
| `notebook_note_templates` | `created_at`, `created_by`, `updated_at` |
| `notebook_note_versions` | `created_at`, `created_by`, `updated_at` |
| `data_subject_requests` | `created_at`, `updated_at` |
| `data_processing_register` | `created_at`, `created_by`, `updated_at` |
| `personal_data_inventory` | `created_at`, `created_by`, `updated_at` |
| `data_breach_log` | `created_at`, `updated_at` |
| `lgpd_settings` | `created_at`, `updated_at` |
| `data_retention_policies` | `created_at`, `created_by`, `updated_at` |
| `account_lockouts` | `created_at`, `updated_at` |
| `ip_rate_limits` | `created_at`, `updated_at` |
| `crm_companies` | `created_at`, `updated_at` |
| `crm_contacts` | `created_at`, `updated_at` |
| `crm_pipelines` | `created_at`, `updated_at` |
| `crm_stages` | `created_at`, `updated_at` |
| `crm_deals` | `created_at`, `updated_at` |
| `crm_activities` | `created_at`, `updated_at` |
| `crm_icp_profiles` | `created_at`, `updated_at` |
| `crm_cadences` | `created_at`, `updated_at` |
| `crm_cadence_steps` | `created_at`, `updated_at` |
| `crm_cadence_enrollments` | `created_at`, `updated_at` |
| `internal.cron_tokens` | `created_at` |
| `crm_cadence_runs` | `created_at`, `updated_at` |
| `webhook_delivery_logs` | `created_at`, `updated_at` |
| `eval_runs` | `created_at`, `created_by`, `updated_at` |
| `internal.partitioned_families` | `created_at` |
| `traces` | `created_at`, `updated_at` |
| `spans` | `created_at`, `updated_at` |
| `skill_harvest_runs` | `created_at`, `updated_at` |
| `skill_harvest_candidates` | `created_at`, `updated_at` |
| `template_skill_links` | `created_at`, `created_by`, `deleted_by`, `updated_at`, `updated_by` |
| `chat_threads` | `created_at`, `updated_at` |
| `chat_messages` | `created_at`, `updated_at` |
| `skill_reclassification_reviews` | `created_at`, `updated_at` |
| `skill_harvest_checkpoints` | `created_at`, `updated_at` |
| `forensic_snapshots` | `created_at` |
| `agent_traces_v2` | `created_at` |
| `mcp_tools` | `created_at`, `updated_at` |
| `platform_admins` | `created_at` |
| `rate_limit_hits` | `created_at` |
| `agent_sandbox_configs` | `updated_at`, `updated_by` |
| `edge_invocations` | `created_at` |
| `datahub_sync_state` | `created_at`, `updated_at` |
| `ia_credito_colaborador` | `atualizado_em`, `criado_em` |
| `ia_credito_regra` | `criado_em`, `criado_por` |
| `ia_credito_lancamento` | `criado_em` |
| `ia_credito_pedido_extra` | `criado_em` |
| `agent_configs` | `created_at`, `created_by`, `updated_at` |
| `security_config` | `updated_at` |
| `evento_destino` | `atualizado_em`, `criado_em` |
| `evento_entrega` | `atualizado_em`, `criado_em` |
| `ia_credito_acerto_de_venda` | `criado_em` |
| `audit_log_old` | `created_at`, `updated_at` |
| `audit_log_v2_2026_09` | `created_at` |
| `audit_log_v2_2026_10` | `created_at` |
| `audit_log_v2_2026_11` | `created_at` |
| `audit_log_v2_2026_12` | `created_at` |
| `audit_log_v2_2027_01` | `created_at` |
| `audit_log_v2_2027_02` | `created_at` |
| `audit_log_v2_2027_03` | `created_at` |
| `audit_log_v2_2027_04` | `created_at` |
| `audit_log_v2_2027_05` | `created_at` |
| `audit_log_v2_2027_06` | `created_at` |
| `audit_log_v2_2027_07` | `created_at` |
| `audit_log_v2_2027_08` | `created_at` |
| `audit_log_v2_2027_09` | `created_at` |
| `audit_log_v2_2027_10` | `created_at` |
| `audit_log_v2_2027_11` | `created_at` |
| `audit_log_v2_2027_12` | `created_at` |
| `bitrix` | `created_at`, `updated_at` |
| `skill_harvest_runs_old` | `created_at`, `updated_at` |
| `skill_reclassification_reviews_old` | `created_at`, `updated_at` |
| `skill_registry_old` | `created_at`, `updated_at` |
| `trace_events_v2_2026_09` | `created_at` |
| `trace_events_v2_2026_10` | `created_at` |
| `trace_events_v2_2026_11` | `created_at` |
| `trace_events_v2_2026_12` | `created_at` |
| `trace_events_v2_2027_01` | `created_at` |
| `trace_events_v2_2027_02` | `created_at` |
| `trace_events_v2_2027_03` | `created_at` |
| `trace_events_v2_2027_04` | `created_at` |
| `trace_events_v2_2027_05` | `created_at` |
| `trace_events_v2_2027_06` | `created_at` |
| `trace_events_v2_2027_07` | `created_at` |
| `trace_events_v2_2027_08` | `created_at` |
| `trace_events_v2_2027_09` | `created_at` |
| `trace_events_v2_2027_10` | `created_at` |
| `trace_events_v2_2027_11` | `created_at` |
| `trace_events_v2_2027_12` | `created_at` |
| `user_filter_preferences_old` | `created_at`, `updated_at` |
| `audit_log_safe` | `created_at` |
| `forum_posts_public` | `created_at`, `updated_at` |
| `forum_posts_safe` | `created_at`, `updated_at` |
| `forum_threads_public` | `created_at` |
| `forum_threads_safe` | `created_at` |
| `oncall_schedule_safe` | `created_at`, `created_by` |
| `skill_registry_safe` | `created_at`, `created_by`, `updated_at` |
| `usage_records_cost_safe` | `created_at` |

## Dados pessoais / sensíveis (LGPD — cuidado em logs, exports, prompts de IA)

| Tabela | Coluna |
|---|---|
| `auth_attempts` | `email` |
| `auth_attempts` | `ip_address` |
| `workspace_members` | `email` |
| `consent_records` | `ip_address` |
| `rate_limit_logs` | `ip_address` |
| `security_events` | `ip_address` |
| `credential_audit_logs` | `ip_address` |
| `ip_whitelist` | `ip_address` |
| `access_blocked_log` | `ip_address` |
| `assets` | `ip_address` |
| `workspace_member_emails` | `email` |
| `audit_log` | `ip_address` |
| `audit_log_v2` | `ip_address` |
| `audit_events` | `ip_address` |
| `slack_user_cache` | `email` |
| `data_subject_requests` | `ip_address` |
| `account_lockouts` | `email` |
| `account_lockouts` | `ip_address` |
| `ip_rate_limits` | `ip_address` |
| `crm_contacts` | `email` |
| `crm_contacts` | `phone` |
| `audit_log_old` | `ip_address` |
| `audit_log_v2_2026_09` | `ip_address` |
| `audit_log_v2_2026_10` | `ip_address` |
| `audit_log_v2_2026_11` | `ip_address` |
| `audit_log_v2_2026_12` | `ip_address` |
| `audit_log_v2_2027_01` | `ip_address` |
| `audit_log_v2_2027_02` | `ip_address` |
| `audit_log_v2_2027_03` | `ip_address` |
| `audit_log_v2_2027_04` | `ip_address` |
| `audit_log_v2_2027_05` | `ip_address` |
| `audit_log_v2_2027_06` | `ip_address` |
| `audit_log_v2_2027_07` | `ip_address` |
| `audit_log_v2_2027_08` | `ip_address` |
| `audit_log_v2_2027_09` | `ip_address` |
| `audit_log_v2_2027_10` | `ip_address` |
| `audit_log_v2_2027_11` | `ip_address` |
| `audit_log_v2_2027_12` | `ip_address` |
| `audit_log_safe` | `ip_address` |
| `workspace_members_directory` | `email` |
| `workspace_members_safe` | `email` |

## Colunas de dinheiro (tipo importa: numeric ✅ / float ❌)

| Tabela | Coluna | Tipo |
|---|---|---|
| `agent_usage` | `total_cost_usd` | `number` |
| `oracle_history` | `total_cost_usd` | `NUMERIC` |
| `oracle_history` | `total_latency_ms` | `INTEGER` |
| `oracle_history` | `total_tokens` | `INTEGER` |
| `session_traces` | `cost_usd` | `NUMERIC` |
| `usage_records` | `cost_usd` | `NUMERIC` |
| `workflow_runs` | `total_steps` | `INTEGER` |
| `workflow_runs` | `total_cost_usd` | `NUMERIC` |
| `workflow_runs` | `total_tokens` | `INTEGER` |
| `workflow_step_runs` | `cost_usd` | `NUMERIC` |
| `workflow_executions` | `total_cost_usd` | `NUMERIC(10,` |
| `workflow_executions` | `total_tokens` | `INTEGER` |
| `workflow_executions` | `total_duration_ms` | `INTEGER` |
| `workflow_checkpoints` | `cost_usd` | `NUMERIC(10,` |
| `execution_history` | `cost_brl` | `NUMERIC(10,4)` |
| `batch_jobs` | `total_items` | `INTEGER` |
| `batch_jobs` | `total_batches` | `INTEGER` |
| `help_centers` | `custom_domain` | `text` |
| `agent_experiment_runs` | `cost_usd` | `NUMERIC` |
| `agent_experiment_runs` | `feedback` | `TEXT` |
| `agent_eval_runs` | `total_items` | `INTEGER` |
| `agent_eval_runs` | `total_cost_usd` | `NUMERIC` |
| `agent_eval_results` | `cost_usd` | `NUMERIC` |
| `replay_forks` | `total_steps` | `INTEGER` |
| `replay_forks` | `cost_usd` | `NUMERIC(10,6)` |
| `skill_marketplace_meta` | `price_cents` | `INTEGER` |
| `skill_purchases` | `amount_cents` | `INTEGER` |
| `creator_payouts` | `total_cents` | `INTEGER` |
| `prompt_experiment_runs` | `cost_cents` | `NUMERIC(10,4)` |
| `voice_sessions` | `cost_cents` | `INTEGER` |
| `browser_sessions` | `cost_cents` | `INTEGER` |
| `graph_executions` | `total_cost_cents` | `INTEGER` |
| `compliance_reports` | `total_controls` | `INTEGER` |
| `sbom_snapshots` | `total_components` | `INTEGER` |
| `pentest_engagements` | `total_findings` | `INTEGER` |
| `agent_traces` | `cost_usd` | `NUMERIC` |
| `internal.query_stats_snapshots` | `total_exec_ms` | `NUMERIC` |
| `internal.query_perf_baseline` | `total_exec_ms` | `NUMERIC` |
| `internal.query_perf_snapshots` | `total_exec_ms` | `NUMERIC` |
| `crm_deals` | `amount` | `NUMERIC(14,2)` |
| `skill_harvest_checkpoints` | `total_files` | `INTEGER` |
| `agent_traces_v2` | `cost_usd` | `NUMERIC` |
| `ia_credito_lancamento` | `custo_usd` | `numeric(14,6)` |
| `skill_registry_old` | `total_runs` | `number` |
| `agent_daily_metrics` | `total_cost_usd` | `number` |
| `agent_daily_metrics` | `total_tokens` | `number` |
| `edge_function_slo` | `taxa_erro_pct` | `number` |
| `knowledge_graph_health` | `total_score` | `number` |
| `knowledge_graph_health_v` | `total_score` | `number` |
| `llm_cost_by_caller` | `cost_usd` | `number` |
| `slack_dispatch_health` | `total_dispatches` | `number` |
| `slo_metrics_hourly` | `total_cost_usd` | `number` |
| `slo_metrics_hourly` | `total_tokens` | `number` |
| `slo_metrics_hourly` | `total_traces` | `number` |
| `usage_records_cost_safe` | `cost_usd` | `number` |
