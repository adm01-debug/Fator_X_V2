# public.semantic_dictionary

> Dicionário estrutural do catálogo PostgreSQL. Inclui schemas, tabelas e colunas que não podem receber COMMENT ON diretamente por restrições de ownership; as descrições são geradas a partir de metadados, não presumem regras de negócio.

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
| 1 | `object_key` | `text` | não |  |  |  |
| 2 | `object_kind` | `text` | não |  |  |  |
| 3 | `schema_name` | `text` | não |  |  |  |
| 4 | `relation_name` | `text` | sim |  |  |  |
| 5 | `attribute_name` | `text` | sim |  |  |  |
| 6 | `owner_name` | `text` | sim |  |  |  |
| 7 | `description` | `text` | não |  |  |  |
| 8 | `existing_comment` | `text` | sim |  |  |  |
| 9 | `catalog_metadata` | `jsonb` | não | `'{}'::jsonb` |  |  |
| 10 | `captured_at` | `timestamp with time zone` | não | `now()` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| semantic_dictionary_check | CHECK | `CHECK (object_kind = 'schema'::text AND relation_name IS NULL AND attribute_name IS NULL OR object_kind = 'table'::text AND relation_name IS NOT NULL AND attribute_name IS NULL OR object_kind = 'column'::text AND relation_name IS NOT NULL AND attribute_name IS NOT NULL)` |  |  | sim |
| semantic_dictionary_object_kind_check | CHECK | `CHECK (object_kind = ANY (ARRAY['schema'::text, 'table'::text, 'column'::text]))` |  |  | sim |
| semantic_dictionary_pkey | PRIMARY KEY | `PRIMARY KEY (object_key)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| semantic_dictionary_pkey | btree | object_key | sim | sim |  | `CREATE UNIQUE INDEX semantic_dictionary_pkey ON public.semantic_dictionary USING btree (object_key)` |


## Policies (RLS)

### `admin_read_dictionary`

| campo | valor |
|---|---|
| comando | SELECT |
| tipo | PERMISSIVE |
| roles | authenticated |
| USING | `is_platform_admin(( SELECT auth.uid() AS uid))` |
| WITH CHECK |  |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
