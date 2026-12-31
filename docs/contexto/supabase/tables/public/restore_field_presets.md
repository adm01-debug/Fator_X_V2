# public.restore_field_presets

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
| 2 | `user_id` | `uuid` | não |  |  |  |
| 3 | `name` | `text` | não |  |  |  |
| 4 | `copy_prompt` | `boolean` | não | `true` |  |  |
| 5 | `copy_tools` | `boolean` | não | `true` |  |  |
| 6 | `copy_model` | `boolean` | não | `true` |  |  |
| 7 | `is_default` | `boolean` | não | `false` |  |  |
| 8 | `created_at` | `timestamp with time zone` | não | `now()` |  |  |
| 9 | `updated_at` | `timestamp with time zone` | não | `now()` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| restore_field_presets_at_least_one | CHECK | `CHECK (copy_prompt OR copy_tools OR copy_model)` |  |  | sim |
| restore_field_presets_name_len | CHECK | `CHECK (char_length(name) >= 1 AND char_length(name) <= 60)` |  |  | sim |
| restore_field_presets_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |
| restore_field_presets_user_name_unique | UNIQUE | `UNIQUE (user_id, name)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_restore_field_presets_one_default | btree | user_id | sim | sim | `(is_default = true)` | `CREATE UNIQUE INDEX idx_restore_field_presets_one_default ON public.restore_field_presets USING btree (user_id) WHERE (is_default = true)` |
| idx_restore_field_presets_user | btree | user_id, created_at | não | sim |  | `CREATE INDEX idx_restore_field_presets_user ON public.restore_field_presets USING btree (user_id, created_at DESC)` |
| restore_field_presets_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX restore_field_presets_pkey ON public.restore_field_presets USING btree (id)` |
| restore_field_presets_user_name_unique | btree | user_id, name | sim | sim |  | `CREATE UNIQUE INDEX restore_field_presets_user_name_unique ON public.restore_field_presets USING btree (user_id, name)` |


## Policies (RLS)

### `Users create own restore presets`

| campo | valor |
|---|---|
| comando | INSERT |
| tipo | PERMISSIVE |
| roles | public |
| USING |  |
| WITH CHECK | `(auth.uid() = user_id)` |

### `Users delete own restore presets`

| campo | valor |
|---|---|
| comando | DELETE |
| tipo | PERMISSIVE |
| roles | public |
| USING | `(auth.uid() = user_id)` |
| WITH CHECK |  |

### `Users update own restore presets`

| campo | valor |
|---|---|
| comando | UPDATE |
| tipo | PERMISSIVE |
| roles | public |
| USING | `(auth.uid() = user_id)` |
| WITH CHECK | `(auth.uid() = user_id)` |

### `Users view own restore presets`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | public |
| USING | `(auth.uid() = user_id)` |
| WITH CHECK |  |


## Triggers

| nome | timing | eventos | nível | status | função |
|---|---|---|---|---|---|
| trg_restore_field_presets_updated_at | BEFORE | UPDATE | ROW | enabled | public.update_updated_at_column |


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
