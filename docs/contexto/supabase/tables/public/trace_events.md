# public.trace_events

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | não |
| policies | 4 |
| realtime (publication) | não |
| replica identity | default |
| vem de extensão | não |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  |  |
| 2 | `session_trace_id` | `uuid` | sim |  |  |  |
| 3 | `event_type` | `text` | não |  |  |  |
| 4 | `data` | `jsonb` | sim | `'{}'::jsonb` |  |  |
| 5 | `created_at` | `timestamp with time zone` | sim | `now()` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| trace_events_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| trace_events_session_trace_id_fkey | FOREIGN KEY | `FOREIGN KEY (session_trace_id) REFERENCES session_traces(id) ON DELETE CASCADE` | CASCADE | NO ACTION | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_trace_events_created_desc | btree | created_at | não | sim |  | `CREATE INDEX idx_trace_events_created_desc ON public.trace_events USING btree (created_at DESC)` |
| idx_trace_events_session | btree | session_trace_id, created_at | não | sim |  | `CREATE INDEX idx_trace_events_session ON public.trace_events USING btree (session_trace_id, created_at DESC)` |
| idx_trace_events_session_trace_id | btree | session_trace_id | não | sim |  | `CREATE INDEX idx_trace_events_session_trace_id ON public.trace_events USING btree (session_trace_id)` |
| idx_trace_events_trace_created | btree | session_trace_id, created_at | não | sim |  | `CREATE INDEX idx_trace_events_trace_created ON public.trace_events USING btree (session_trace_id, created_at)` |
| trace_events_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX trace_events_pkey ON public.trace_events USING btree (id)` |


## Policies (RLS)

### `Block delete on trace_events`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `false` |
| WITH CHECK |  |

### `Block update on trace_events`

| campo | valor |
|---|---|
| comando | UPDATE |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `false` |
| WITH CHECK | `false` |

### `trace_events_insert`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING |  |
| WITH CHECK | `(session_trace_id IN ( SELECT st.id    FROM (session_traces st      JOIN sessions s ON ((st.session_id = s.id)))   WHERE (s.user_id = auth.uid())))` |

### `trace_events_select`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `(session_trace_id IN ( SELECT st.id    FROM (session_traces st      JOIN sessions s ON ((st.session_id = s.id)))   WHERE (s.user_id = auth.uid())))` |
| WITH CHECK |  |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
