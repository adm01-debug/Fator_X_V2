# public.rate_limit_hits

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
| 1 | `id` | `bigint` | não | `nextval('rate_limit_hits_id_seq'::regclass)` |  |  |
| 2 | `identifier` | `text` | não |  |  |  |
| 3 | `bucket` | `text` | não |  |  |  |
| 4 | `created_at` | `timestamp with time zone` | não | `now()` |  |  |


## Constraints

| nome | tipo | definição | on delete | on update | validada |
|---|---|---|---|---|---|
| rate_limit_hits_pkey | PRIMARY KEY | `PRIMARY KEY (id)` |  |  | sim |


## Índices

| nome | método | colunas | único | válido | predicado | definição |
|---|---|---|---|---|---|---|
| idx_rate_limit_hits_lookup | btree | identifier, bucket, created_at | não | sim |  | `CREATE INDEX idx_rate_limit_hits_lookup ON public.rate_limit_hits USING btree (identifier, bucket, created_at DESC)` |
| rate_limit_hits_pkey | btree | id | sim | sim |  | `CREATE UNIQUE INDEX rate_limit_hits_pkey ON public.rate_limit_hits USING btree (id)` |


## Policies (RLS)

### `sem_acesso_pela_api`

| campo | valor |
|---|---|
| comando | ALL |
| tipo | PERMISSIVE |
| roles | anon, authenticated |
| USING | `false` |
| WITH CHECK | `false` |


## Triggers

_nenhum_


## Grants

| role | privilégios |
|---|---|
| anon | REFERENCES, SELECT, TRIGGER |
| authenticated | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
| service_role | DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE |
