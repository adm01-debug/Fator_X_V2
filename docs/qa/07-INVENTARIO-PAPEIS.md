# 07 — Inventário de papéis (etapa 078)

> Medido no banco de produção `qdlnzopxrlsoljcrcmzv` em **02/12/2026**, por consulta direta
> (MCP `SUPABASE_FATOR_X_V2`, somente leitura). Esta é a medição que as etapas **079, 080, 081 e
> 082** exigem **antes** de qualquer mudança em papel — nenhuma delas deve ser escrita sem ela.

## 1. Veredito em uma linha

**Os dois guardas de "é admin?" discordam entre si, e o valor `workspace_admin` gravado em
`workspace_members.role` é recusado pelo guarda por workspace.** Há hoje em produção **1 pessoa que é
admin no dado e não é admin para o código**.

## 2. O que existe no banco

| Fonte                           | Linhas | Valores distintos                                                            |
| ------------------------------- | ------ | ---------------------------------------------------------------------------- |
| `public.user_roles.role_key`    | 4      | `workspace_admin`                                                            |
| `public.workspace_members.role` | 7      | `admin`, `workspace_admin`                                                   |
| `public.roles.key` (catálogo)   | 6      | `agent_editor`, `auditor`, `editor`, `operator`, `viewer`, `workspace_admin` |

Observações que decidem as etapas seguintes:

- **`admin` não está no catálogo `roles`** e é o valor de **6 das 7** linhas de `workspace_members`.
- **`owner` não está no catálogo** e não aparece em nenhuma linha, embora os guardas o aceitem.
- **`workspace_admin` está no catálogo** e **é recusado** pelo guarda por workspace (ver §3).

## 3. Os dois guardas, lado a lado

Corpo lido de `pg_get_functiondef` em 02/12/2026:

| Função                                                  | O que lê                                              | Aceita               |
| ------------------------------------------------------- | ----------------------------------------------------- | -------------------- |
| `is_workspace_admin(_user_id uuid)`                     | `user_roles.role_key`                                 | só `workspace_admin` |
| `is_workspace_admin(_user_id uuid, _workspace_id uuid)` | `workspaces.owner_id` **ou** `workspace_members.role` | só `owner` e `admin` |

As duas são `STABLE SECURITY DEFINER` e recusam quando `_user_id` não é `auth.uid()` (salvo
`service_role`) — isso está correto nas duas.

**O defeito é o vocabulário:** a de 1 argumento exige exatamente o valor que a de 2 argumentos
recusa, e vice-versa.

## 4. Quem passa em quê, medido

| `workspace_members.role` | Linhas | Passa no guarda de 2 args | Também em `user_roles` (passa no de 1 arg) |
| ------------------------ | ------ | ------------------------- | ------------------------------------------ |
| `admin`                  | 6      | **sim**                   | 4 de 6                                     |
| `workspace_admin`        | 1      | **não**                   | 0 de 1                                     |

Consequências concretas:

1. **1 linha** (`role = 'workspace_admin'`) falha nos **dois** guardas: a pessoa não consegue agir como
   admin em nada, embora o dado diga que ela é.
2. **2 linhas** (`role = 'admin'` sem `user_roles`) passam no guarda por workspace e falham no guarda
   global — permissão depende de qual das duas funções a tela chamou.

## 5. O que isso define para as etapas 079–082

- **079 (fonte única de verdade):** `workspace_members.role` é a fonte com mais dado (7 linhas contra 4) e
  é a única que amarra papel a workspace. `user_roles` não tem coluna de workspace, então não serve para
  um produto multi-inquilino. **A recomendação medida é eleger `workspace_members.role`** — e isso **exige
  o dono**, porque muda quem é admin hoje.
- **080 (guarda ler só a fonte eleita):** a correção não é só trocar a tabela lida; é **unificar o
  vocabulário**. Qualquer solução que mantenha `admin` e `workspace_admin` como valores diferentes
  reproduz o defeito. Precisa de migration (normalizar os valores + `CHECK` na coluna) — **DDL em
  produção, exige o dono**.
- **081 (recusar papel fora do vocabulário):** o catálogo `roles` precisa ganhar o valor que de fato se
  usa, ou os dados precisam passar a usar o que o catálogo tem. Hoje `admin` é gravável e não é
  catalogado; `owner` é aceito pelo guarda e não existe em lugar nenhum.
- **082 (`invite_workspace_member` resolver o usuário pelo e-mail):** independe da decisão acima e pode
  ser feita antes.

## 6. O que NÃO foi medido

- Não foi medido **qual tela chama qual overload** — isso é leitura de código (`src/hooks/useRBAC.ts`,
  `src/services/teamsService.ts`) e entra na etapa 080.
- Não foi medido o efeito nas policies de RLS que chamam `is_workspace_admin(uuid, uuid)`: a lista
  completa dessas policies é trabalho da etapa 071.
