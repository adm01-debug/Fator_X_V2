# P2 · Tbl-003 — RPCs GRC ausentes no banco (61 no total)

**Regra**: RN-16 · **Status**: **RESOLVIDA no que foi medido** (02/12/2026) · **Tipo**: DDL · **Regra 8**: era SIM

## ⚠️ Medicao de 02/12/2026 — NAO escreva migration para estes RPCs

O numero desta pendencia esta desatualizado em mais de 4x: o banco tem **203** funcoes no schema `public`,
nao 41. E **todos** os RPCs citados abaixo como ausentes **existem** em `pg_proc`:

| RPC                         | Existe em 02/12 |
| --------------------------- | --------------- |
| `get_masked_secrets`        | sim             |
| `get_synthetic_summary`     | sim             |
| `register_risk`             | sim             |
| `register_vendor`           | sim             |
| `check_budget`              | sim             |
| `enforce_budget`            | sim             |
| `detect_cost_anomalies`     | sim             |
| `start_game_day`            | sim             |
| `record_game_day_event`     | sim             |
| `complete_game_day`         | sim             |
| `increment_webhook_counter` | sim             |

Nao foram verificados `review_risk` e `assess_vendor` nesta medicao.

O que **resta de verdade** nao e criar RPC: e verificar se cada pagina lista e grava sem throw. Isso NAO foi
executado. E ha um achado adjacente, medido na mesma sessao, que importa mais que a existencia do RPC:
**`public.workspace_budgets` tem 0 linhas**, entao `check_budget` devolve `configured = false` para todo
workspace e **nenhum caminho de orcamento pode barrar gasto hoje** — o RPC existe e e inerte.

O texto abaixo e o registro historico do estado em 20/11 e esta mantido de proposito.

## Problema

Banco tem 41 RPCs (verificado pg_proc). Services chamam RPCs que nao existem e dao throw em runtime (ref `docs/auditoria-estado-2026-08/02-services.md:27`). Criticos verificados:

- `get_masked_secrets` (`settingsService.ts:41` -> quebra a LISTAGEM de segredos, e leitura)
- `get_synthetic_summary` (`syntheticService.ts:91` -> painel uptime/latencia quebra)
- GRC: `register_risk`, `review_risk`, `register_vendor`, `assess_vendor`, `check_budget`, `enforce_budget`, `detect_cost_anomalies`
- Game Day: `start_game_day`, `record_game_day_event`, `complete_game_day` (Tbl-002)

## Impacto

Paginas de Risco, Fornecedores, Orcamento, Custos, Segredos e Monitoramento Sintetico quebram na UI onde dependem desses RPCs.

## Solucao

Criar os RPCs ausentes (espelhando a logica pretendida nos services):

1. `get_masked_secrets(workspace_id)` -> retorna mask dos secrets (admin/owner) — P1 (e leitura).
2. Demais RPCs GRC por pagina, uma migration por cluster.

## Validacao

- Cada pagina lista/grava sem throw.
- Auditoria: pg_proc contem os RPCs.
