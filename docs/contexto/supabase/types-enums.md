# Tipos customizados (enums, domains, composites)

| tipo | kind | valores / definição | usado em |
|---|---|---|---|
| public.agent_status | enum | draft, configured, testing, staging, review, production, monitoring, deprecated, archived |  |
| public.asset_classification | enum | public, internal, confidential, restricted | public.assets.classification |
| public.asset_environment | enum | production, staging, development, testing |  |
| public.asset_status | enum | active, maintenance, decommissioned, lost | public.asset_audits.status_after |
| public.asset_type | enum | hardware, software, cloud_resource, saas_account, network_device, mobile_device, iot, other |  |
| public.bcp_category | enum | core, supporting, analytical, external |  |
| public.bcp_criticality | enum | tier_1, tier_2, tier_3, tier_4 |  |
| public.bcp_system_status | enum | operational, degraded, down, retired |  |
| public.bcp_test_type | enum | tabletop, walkthrough, simulation, full_failover | public.bcp_test_runs.test_type |
| public.change_decision | enum | approve, reject, request_changes | public.change_approvals.decision |
| public.change_risk_level | enum | low, medium, high, critical |  |
| public.change_status | enum | draft, pending_approval, approved, rejected, scheduled, in_progress, completed, rolled_back, failed |  |
| public.change_type | enum | standard, normal, emergency |  |
| public.ir_incident_type | enum | data_breach, ddos, ransomware, account_takeover, insider_threat, service_outage, supply_chain, other |  |
| public.ir_phase | enum | detect, contain, eradicate, recover, postmortem | public.ir_playbook_steps.phase |
| public.ir_playbook_status | enum | draft, active, archived |  |
| public.ir_severity | enum | low, medium, high, critical | public.ir_playbooks.severity_default |
| public.ir_tabletop_outcome | enum | pass, partial, fail, scheduled | public.ir_tabletop_exercises.outcome |
| public.trace_level | enum | debug, info, warning, error, critical | public.agent_traces_v2.level |
