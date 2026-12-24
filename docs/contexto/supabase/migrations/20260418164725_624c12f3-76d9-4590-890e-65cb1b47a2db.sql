CREATE INDEX IF NOT EXISTS idx_agent_installed_skills_skill_id ON public.agent_installed_skills(skill_id)

CREATE INDEX IF NOT EXISTS idx_agent_memories_workspace_id ON public.agent_memories(workspace_id)

CREATE INDEX IF NOT EXISTS idx_alerts_agent_id ON public.alerts(agent_id)

CREATE INDEX IF NOT EXISTS idx_api_keys_workspace_id ON public.api_keys(workspace_id)

CREATE INDEX IF NOT EXISTS idx_browser_sessions_agent_id ON public.browser_sessions(agent_id)

CREATE INDEX IF NOT EXISTS idx_compliance_evidence_control_id ON public.compliance_evidence(control_id)

CREATE INDEX IF NOT EXISTS idx_compliance_reports_framework_id ON public.compliance_reports(framework_id)

CREATE INDEX IF NOT EXISTS idx_deploy_connections_workspace_id ON public.deploy_connections(workspace_id)

CREATE INDEX IF NOT EXISTS idx_environments_workspace_id ON public.environments(workspace_id)

CREATE INDEX IF NOT EXISTS idx_evaluation_datasets_workspace_id ON public.evaluation_datasets(workspace_id)

CREATE INDEX IF NOT EXISTS idx_forum_posts_parent_post_id ON public.forum_posts(parent_post_id)

CREATE INDEX IF NOT EXISTS idx_graph_executions_workspace_id ON public.graph_executions(workspace_id)

CREATE INDEX IF NOT EXISTS idx_help_centers_knowledge_base_id ON public.help_centers(knowledge_base_id)

CREATE INDEX IF NOT EXISTS idx_help_centers_workspace_id ON public.help_centers(workspace_id)

CREATE INDEX IF NOT EXISTS idx_kb_query_gaps_resolved_article_id ON public.kb_query_gaps(resolved_article_id)

CREATE INDEX IF NOT EXISTS idx_risk_register_related_finding_id ON public.risk_register(related_finding_id)

CREATE INDEX IF NOT EXISTS idx_session_traces_session_id ON public.session_traces(session_id)

CREATE INDEX IF NOT EXISTS idx_test_cases_dataset_id ON public.test_cases(dataset_id)

CREATE INDEX IF NOT EXISTS idx_tool_policies_agent_id ON public.tool_policies(agent_id)

CREATE INDEX IF NOT EXISTS idx_tool_policies_tool_integration_id ON public.tool_policies(tool_integration_id)

CREATE INDEX IF NOT EXISTS idx_trace_events_session_trace_id ON public.trace_events(session_trace_id)

CREATE INDEX IF NOT EXISTS idx_usage_records_agent_id ON public.usage_records(agent_id)

CREATE INDEX IF NOT EXISTS idx_vector_indexes_knowledge_base_id ON public.vector_indexes(knowledge_base_id)

CREATE INDEX IF NOT EXISTS idx_vulnerability_findings_component_id ON public.vulnerability_findings(component_id)

CREATE INDEX IF NOT EXISTS idx_workflow_steps_agent_id ON public.workflow_steps(agent_id)

CREATE INDEX IF NOT EXISTS idx_workspaces_owner_id ON public.workspaces(owner_id)
