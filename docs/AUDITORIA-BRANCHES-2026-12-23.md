# Auditoria byte a byte das branches — 23/12/2026 (revisada em 01/03/2027)

Ordem do dono: nenhuma branch ou PR é apagada sem prova de que o trabalho já está na `main`
ou na fold da #607 (`claude/merge-fold-582-2212-2400`). Este documento registra a prova.

## Método

Para cada `refs/heads` remoto, comparação **por blob SHA**, arquivo a arquivo:

```
mb=$(git merge-base HEAD origin/<branch>)
a=$(git rev-parse "origin/<branch>:<arquivo>")   # conteúdo na branch
c=$(git rev-parse "HEAD:<arquivo>")              # conteúdo na fold
```

`git diff HEAD...branch` **não** serve: com múltiplas merge-bases ele reporta como "exclusivo"
arquivo que a fold já tem igual. Foi esse erro que gerou a lista inflada da primeira auditoria
(ele apontava 45 arquivos exclusivos numa branch cujo conteúdo real é 1 linha).

Status em 01/03/2027: `origin/main` = `73cd3dd8f`; a fold já absorveu a main (merge-base = main).

## Incorporadas — 0 arquivos diferentes

| Branch | Prova |
|---|---|
| `claude/feat-branches-antigas-fold-261221-1900` | 0 arquivos, 0 commits exclusivos |
| `claude/feat-lote-prs-261223-0830` | 0 arquivos, 0 commits exclusivos |
| `computador_local` | 0 arquivos, 0 commits exclusivos |
| `claude/chore-auditoria-design-261223-0925` | 0 arquivos (3 commits são merges de `main`) |
| `claude/fix-fold-582-conflito-ci-261223-1100` | 0 arquivos |
| `claude/feat-creditos-ia-261223-1545` | `CreditosIA*Page.tsx`, `creditosIAService.ts`, rotas `/creditos-ia` e `/settings/creditos-ia` presentes em `App.tsx:764,774` e `AppSidebar.tsx:242-243`; os 7 arquivos que diferem são a versão **anterior** (a branch removeria `SecondFactorRequiredGate`) |

## Resgatadas (PR aberta levando o conteúdo para a `main`)

| Branch | O que tinha | PR |
|---|---|---|
| `copilot/infra-prune-guarda-main-231223-2305` | `Edge Prune` validava a cópia local; rodando numa branch apagava em produção função que a `main` ainda considera viva (incidente de 23/12/2026, run `51367882020`) | #637 |
| `claude/fix-contexto-banco-indisponivel-261223-0800` | banco fora do ar derrubava o `supabase_snapshot` inteiro; agora preserva a coleta anterior e publica as seções sem banco | #637 |

## Superadas — a fold tem a versão mais completa

| Branch | Evidência |
|---|---|
| `resgate/20261223/NAO-COMMITADO-87518f2` | CRM nativo em versão embrionária: `crmEventDispatch.ts` 175 linhas (fold 182), `crm-event-dispatch/index.ts` 261 (fold 271), `CrmEventAutomationPanel.tsx` 271 (fold 274) |
| `resgate/20261223/resgate-582-bitrix-e3691ad` | `formularioCredencial.ts` já corrigido na fold (mensagem não cita mais `bitrix24`); `SettingsPage.tsx` da branch remove 45 linhas que a fold tem |
| `claude/resgate-530-543-547-261223-1105` | `hf-autotrain`: só reformatação de lint (aspas, quebras, tipos documentais). Mesmas 8 ações do Zod, mesmo contrato |
| `resgate/20261223/{stash0-be4c0b6,stash1-53b52d7,NAO-COMMITADO-30b9488}` | snapshots do manifesto e das edges **antes** do sunset: reintroduzem `bitrix24-api`, `bitrix24-oauth`, `crm-bitrix-sync`. Aplicar quebra o build |
| `dependabot/*` (react, sentry, sonner, lucide) | regridem versões (`lucide-react` 1.90.0→0.462.0, `react-router-dom` 7.18.8→7.18.7); a `main` está à frente em todas |

## Reintroduzem o Bitrix24 — fechar, não mergear

| Branch | Por quê |
|---|---|
| `copilot/infra-aposenta-bitrix-fatorx-261224-0000` | apesar do nome, o conteúdo exclusivo é a versão **pré-sunset**: 33 arquivos com `Bitrix24Connect`/`Bitrix24WebhookPanel`/`bitrix24WebhookService` |
| `copilot/chore-aposenta-edges-bitrix-fatorx-261231` | idem, 9 arquivos |
| `copilot/feat-monitor-eventos-crm-261231` | adiciona aba **Bitrix24**; a fold já tem a aba **CRM nativo** (melhor) |
| `copilot/fix-painel-eventos-erro-261231` | altera `Bitrix24WebhookPanel`, removido no sunset |
| `copilot/infra-restaura-crm-bitrix-sync-231223-2310` | declara as 4 edges Bitrix no manifesto |
| `copilot/infra-resgata-migrations-drift-231223-2320` | único conteúdo exclusivo é remover a linha `bitrix24-webhook` do `edge-contract_test.ts` — que a fold **já não tem** |

Prova de que esses componentes não existem mais:
`supabase/functions/{bitrix24-api,bitrix24-oauth,bitrix24-webhook,crm-bitrix-sync}` e
`src/services/bitrix24WebhookService.ts`, `src/components/integrations/Bitrix24{Connect,WebhookPanel}.tsx`
ausentes na fold. Ver também `docs/SUBSTITUICAO-BITRIX24.md`.

## Conclusão

- Trabalho exclusivo relevante: **2** (as duas resgatadas na #637)
- Branches que seriam regressão se aplicadas: **11**
- Dados perdidos: **0**
