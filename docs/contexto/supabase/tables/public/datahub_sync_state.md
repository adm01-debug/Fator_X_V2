# public.datahub_sync_state

> Estado da sincronizacao de cada tabela de origem lida pelo DataHub (aba Sync).

| propriedade | valor |
|---|---|
| tipo | table |
| owner | postgres |
| RLS habilitado | sim |
| RLS forçado (owner) | não |
| policies | 1 |
| realtime (publication) | não |
| replica identity | default |
| vem de extensão | não |


## Colunas

| # | coluna | tipo | nullable | default | identity/generated | comentário |
|---|---|---|---|---|---|---|
| 1 | `id` | `uuid` | não | `gen_random_uuid()` |  |  |
| 2 | `source_db` | `text` | não |  |  |  |
| 3 | `source_table` | `text` | não |  |  |  |
| 4 | `records_total` | `integer` | não | `0` |  |  |
| 5 | `records_synced` | `integer` | não | `0` |  |  |
| 6 | `last_sync_at` | `timestamp with time zone` | sim |  |  |  |
| 7 | `next_sync_at` | `timestamp with time zone` | sim |  |  |  |
| 8 | `status` | `text` | não | `'pending'::text` |  |  |
| 9 | `enabled` | `boolean` | não | `true` |  |  |
| 10 | `error` | `text` | sim |  |  |  |
| 11 | `created_at` | `timestamp with time zone` | não | `now()` |  |  |
| 12 | `updated_at` | `timestamp with time zone` | não | `now()` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| datahub_sync_state_origem_unica | UNIQUE | `UNIQUE (source_db, source_table)` |  |  | sim |
| datahub_sync_state_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| datahub_sync_state_status_check | CHECK | `CHECK (status = ANY (ARRAY['pending'::text, 'syncing'::text, 'synced'::text, 'failed'::text, 'partial'::text]))` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| datahub_sync_state_agenda_idx | btree | enabled, next_sync_at | não | sim | `enabled` | `CREATE INDEX datahub_sync_state_agenda_idx ON public.datahub_sync_state USING btree (enabled, next_sync_at) WHERE enabled` |
| datahub_sync_state_origem_unica | btree | source_db, source_table | sim | sim |  | `CREATE UNIQUE INDEX datahub_sync_state_origem_unica ON public.datahub_sync_state USING btree (source_db, source_table)` |
| datahub_sync_state_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX datahub_sync_state_pkey ON public.datahub_sync_state USING btree (id)` |


## Policies (RLS)

### `datahub_sync_state_leitura`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `true` |
| WITH CHECK |  |


## Triggers

| nome | timing | eventos | nível | status | função |
|---|---|---|---|---|---|
| datahub_sync_state_touch | BEFORE | UPDATE | ROW | enabled | public.tg_datahub_sync_state_touch |


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
