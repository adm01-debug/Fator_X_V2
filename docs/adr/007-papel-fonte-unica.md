# ADR-007: `workspace_members.role` é a fonte única de verdade de papel

**Status:** Proposed — aguardando aprovação do dono na PR
**Date:** 2026-12-03
**Supersedes:** a parte do ADR-005 que trata de onde o papel é gravado (o ADR-005 continua aceito para a
separação entre enforcement de UI e RLS; não foi reescrito).
**Etapa:** 079 do `docs/qa/04-PLANO.md` (achado RBAC-06). Autoriza as etapas 308 e 309.

## Context

O produto tem hoje **dois registros de papel**, com vocabulários que não se cruzam:

| Modelo | Coluna | Valores | Quem lê | Quem escreve pelo produto |
| --- | --- | --- | --- | --- |
| Equipe | `workspace_members.role` | `admin`, `editor`, `viewer`, `operator` (`src/lib/validations/dialogSchemas.ts:10`) | RLS (`role IN ('owner','admin')` em `workspace_secrets` e nas policies de LGPD), tela de time | `InviteMemberDialog` → `insertWorkspaceMember` → RPC `invite_workspace_member`; `handle_new_user` grava `'admin'` no criador |
| RBAC | `user_roles.role_key` | chaves de `public.roles`: `workspace_admin`, `agent_editor`, `agent_viewer`, `operator`, `auditor` | `useRBAC` (`src/hooks/useRBAC.ts:67,73`) | `setMemberRole` (`src/services/teamsService.ts`) desde a etapa 057 |

Conviver com os dois só não quebra nada porque `public.is_workspace_admin`
(`supabase/migrations/20260905120000_rls_complete_reconciliation.sql:54-66`) faz `OR` entre eles. Nada
falha, a dívida nunca cobra juros visíveis, e cada correção de permissão fecha um caminho e deixa o outro
aberto. O ADR-005 (`docs/adr/005-rbac-client-side.md`) já **afirma** `workspace_members.role` e, três linhas
acima, cita o `useRBAC` como mecanismo — que lê `user_roles.role_key`. O documento contradiz o código que ele
mesmo descreve.

**Números medidos:** a etapa 306 (levantamento quantitativo dos dois ramos, `ramo2_members` ×
`ramo3_user_roles`) **não foi executada por falta de acesso ao banco de produção nesta sessão** — não há
contagem de linhas por modelo citada aqui, em vez de número inventado. O que foi medido em produção pela
sessão da etapa 057, em 02/12/2026, está registrado no comentário de `setMemberRole`: `workspace_members`
tinha 6 linhas `admin` e 1 `workspace_admin`, enquanto `user_roles` tinha 4 linhas, todas `workspace_admin`.
Ou seja: a maioria dos papéis existia **só** no modelo Equipe, e quem lia `user_roles` não os via.

## Decision

**`workspace_members.role` é a fonte única de verdade de "quem tem qual papel neste workspace".**

1. **Vocabulário oficial de `workspace_members.role`**: `admin`, `editor`, `viewer`, `operator` — os valores
   que já estão gravados e que o `handle_new_user` e `is_workspace_admin` casam. **Nenhum `UPDATE` em massa
   renomeia linhas para as chaves de `roles`**: um `UPDATE … SET role='workspace_admin'` antes da etapa 308
   retiraria o admin de todos os workspaces de uma vez, porque `is_workspace_admin` casa `'admin'`.
2. **A tradução entre os dois vocabulários é um mapa explícito no código**, ligado pela etapa 308 — não por
   migration de dados.
3. **`user_roles` / `roles` / `permissions` continuam sendo o mapa papel → permissão.** É o que
   `getUserPermissions` lê (`src/services/rbacService.ts:142-168`); deixam de ser a fonte de *quem* tem qual
   papel, e passam a ser derivados da fonte única.
4. **`is_workspace_admin` perde o ramo que lê `user_roles`** quando a etapa 308 estiver ligada. Até lá, o
   `OR` fica: removê-lo antes derrubaria o acesso de quem só tem linha em `user_roles`.
5. **`trg_auto_assign_admin` (`20260405000002_rbac_system.sql:232-251`) não é removido neste ADR.** Ele é
   hoje o único mecanismo que cria o primeiro admin de um workspace no modelo RBAC; remoção é decisão da 308,
   depois de a atribuição pela interface estar ligada (etapa 057, já implementada).

## Rationale

- **É o que o código já faz.** O modelo Equipe é o único com escritor vivo na interface desde o signup, e é o
  que a RLS usa em escala (`workspace_secrets`, LGPD). O modelo RBAC tem catálogo e mapa de permissões, mas
  nenhum escritor de produto até a 057.
- **O custo é o menor dos dois.** Escolher o modelo Equipe significa apagar um ramo de função e corrigir
  tipos no front. Escolher o modelo RBAC significaria reescrever as policies de `workspace_secrets` e de
  LGPD — caminho em que a etapa 309 (validação por `CHECK`) deixa de ser necessária e aparece uma reescrita
  de RLS em produção.
- **A FK de `user_roles.role_key` é um argumento real** (garante vocabulário válido), mas o preço é o acima.
  A 309 resolve a falta de validação no modelo Equipe com um `CHECK` sobre a lista do vocabulário, sem
  reescrever policy nenhuma.
- **"Manter os dois e documentar que os dois valem" é o pior caminho**: é o estado de hoje com um ADR em
  cima, dando cobertura formal para a próxima pessoa escrever no modelo errado.

## Consequences

- `useRBAC` passa a derivar o papel da fonte única (etapa 308); `user_roles` fica como índice de permissões.
- `workspace_members.role` ganha `CHECK` com o vocabulário oficial (etapa 309), o que impede a divergência
  voltar por digitação livre.
- A tela de time (etapa 057, `TeamPage.tsx`) já escreve nos dois lugares e passa a ser redundante em um
  deles quando a 308 fechar — a escrita em `user_roles` continua sendo o que mantém o mapa de permissões
  coerente até lá.
- **Zero mudança de comportamento neste ADR**: é documento. O risco de negócio está nas etapas 308/309, que
  executam a decisão em produção.

## Alternativas consideradas

| Alternativa | Por que não |
| --- | --- |
| `user_roles.role_key` como fonte única | Reescrita das policies de `workspace_secrets` e LGPD; a FK não paga esse preço |
| Manter os dois modelos documentados | Formaliza o defeito; a próxima escrita escolhe o modelo errado por acidente |
| Renomear `workspace_members.role` para as chaves de `roles` | Remove o admin de todos os workspaces antes da 308 (`is_workspace_admin` casa `'admin'`) |

## Referências

- `docs/qa/03-ACHADOS.md` — RBAC-05, RBAC-06, RBAC-08
- `docs/qa/04-PLANO.md` — etapas 057, 078, 079, 308, 309
- `src/hooks/useRBAC.ts:67,73,105`, `src/services/rbacService.ts:142-168,170,193`,
  `src/services/teamsService.ts` (`setMemberRole`, `removeMember`)
- `supabase/migrations/20260905120000_rls_complete_reconciliation.sql:54-66`,
  `supabase/migrations/20260405000002_rbac_system.sql:119-125,232-251`
