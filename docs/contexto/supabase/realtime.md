# Realtime

## Publications

| publication | all tables | insert | update | delete | truncate |
|---|---|---|---|---|---|
| supabase_realtime | não | sim | sim | sim | sim |
| supabase_realtime_messages_publication | não | sim | não | não | não |

## Tabelas publicadas (Postgres Changes)

| publication | tabela | replica identity |
|---|---|---|
| supabase_realtime | public.agent_traces | default |
| supabase_realtime | public.agents | default |
| supabase_realtime | public.alerts | default |
| supabase_realtime | public.budget_events | default |
| supabase_realtime | public.cost_alerts | default |
| supabase_realtime | public.document_ingestion_events | default |
| supabase_realtime | public.document_ingestions | default |
| supabase_realtime | public.dr_drills | default |
| supabase_realtime | public.dr_restore_logs | default |
| supabase_realtime | public.evaluation_runs | default |
| supabase_realtime | public.game_day_events | default |
| supabase_realtime | public.game_days | default |
| supabase_realtime | public.incident_runs | default |
| supabase_realtime | public.openclaw_whatsapp_messages | default |
| supabase_realtime | public.security_alerts | default |
| supabase_realtime | public.synthetic_results | default |
| supabase_realtime | public.template_skill_links | default |
| supabase_realtime | public.usage_records | default |
| supabase_realtime_messages_publication | realtime.messages |  |

## Broadcast / Presence (policies em realtime.messages)

_nenhum_
