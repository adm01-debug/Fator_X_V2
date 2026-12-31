# Porta única de agentes por cargo (`agent-invoke`)

Implementa o item **2) PORTA ÚNICA** da TAREFA do coordenador e o §6 da
`ECOSSISTEMA-COORDENACAO/IA/ESPEC-CREDITOS-E-AGENTES-POR-CARGO.md`.

## O problema que ela fecha

Os ~20 sistemas do ecossistema falam com IA de cinco jeitos diferentes e nenhum
deles fecha o circuito (achado do `DOMINIO/07-FATOR-X-ANALISE.md` §3):

| Porta antiga                    | O que faltava                                                                            |
| ------------------------------- | ---------------------------------------------------------------------------------------- |
| `widget-proxy`                  | chamava o provedor **direto**: sem orçamento, sem guardrails, sem registro, sem contexto |
| `llm-gateway`                   | exige JWT de **pessoa**: um sistema servidor-a-servidor não consegue usar                |
| `geo-code` / demais utilitárias | eram uma capacidade, não um agente de cargo                                              |
| `api_keys`                      | nunca houve chave emitida: 0 linhas na tabela                                            |

Resultado: cada tela reimplementava o prompt, o modelo e o custo ficava invisível.

## O que existe agora

```
sistema de origem (Zapp, Promo Gifts, Singu, DP…)
        │  POST /functions/v1/agent-invoke
        │  Authorization: Bearer <jwt do colaborador>
        │  x-api-key: <chave do sistema>        (opcional)
        ▼
  agent-invoke  ──── regras invariantes + system_prompt do agente
        │            (prompt nunca vem de fora)
        ▼
  llm-gateway   ──── orçamento, PII, injeção, custo, trace
        ▼
  provedor
```

Arquivos:

- `supabase/functions/agent-invoke/index.ts` — a porta.
- `supabase/functions/agent-invoke/contrato.ts` — schema, regras invariantes e montagem do prompt (puro, testável).
- `supabase/functions/agent-invoke/contrato.test.ts` — 9 testes de contrato.
- `src/lib/agentInvoke.ts` — cliente tipado para o front.
- `src/components/assistant/AssistenteAgent.tsx` — o **componente comum "Assistente"** que cada tela embute.
- `src/pages/PortalAgentePage.tsx` — rota `/portal/agente`, prova a ponta a ponta dentro do Fator X.

## Contrato

```http
POST /functions/v1/agent-invoke
Content-Type: application/json
Authorization: Bearer <jwt do colaborador>
x-api-key: <chave do sistema>            # opcional; prende o chamador ao workspace

{
  "agente": "vendedor",                   # nome ou uuid, tem de estar publicado
  "colaborador": "fulano@promobrindes.com.br",
  "sistema_origem": "zapp-web",           # slug
  "contexto": { "cliente_id": "…", "etapa": "proposta" },   # só escalares
  "mensagem": "Qual o próximo passo desta negociação?"
}
```

Resposta `200`:

```json
{
  "ok": true,
  "id_execucao": "uuid",
  "agente": { "id": "uuid", "nome": "vendedor" },
  "resposta": "…",
  "sugestoes": [],
  "acoes_propostas": [],
  "capacidades": { "ferramentas": false },
  "custo": { "usd": 0.0004, "tokens": 812 },
  "modelo": "google/gemini-2.5-flash",
  "provedor": "google",
  "latencia_ms": 940
}
```

## Regras que a porta garante

1. **O prompt nunca vem de fora.** Quem chama escolhe o agente; o comportamento
   mora em `agents.config`. Campo extra no corpo é recusado (`.strict()`).
2. **Sempre pelo `llm-gateway`.** Nenhum provedor é chamado direto desta função,
   então orçamento, PII, detecção de injeção e custo valem para todo mundo.
3. **Identidade do colaborador é obrigatória.** Sem JWT → `401`. Se o
   `colaborador` do corpo não for o dono do token → `403 colaborador_nao_confere`.
4. **A chave de sistema é um recorte.** Se `api_keys.agent_id` estiver preso a um
   agente, pedir outro agente devolve `403 agente_fora_do_escopo_da_chave`.
5. **O agente tem de ser do workspace do chamador e estar publicado**
   (`production` ou `monitoring`).
6. **Tudo fica registrado.** Além do trace do gateway, a porta grava
   `agent_traces.event = 'agent.invoke'` com entrada, saída, sistema de origem,
   colaborador e custo. Se esse insert falhar, a resposta é `500` — auditoria
   quebrada não vira sucesso falso.
7. **O agente só sugere.** `acoes_propostas` vazio e `capacidades.ferramentas =
false`: o executor de ferramentas é a lacuna 4 do `07-FATOR-X-ANALISE.md`,
   ainda não habilitada. Quem aplica a ação é a tela de origem, com aprovação
   humana (regra fixa da ESPEC §6).

## Códigos de erro

| HTTP | `error`                                            | Quando                                     |
| ---- | -------------------------------------------------- | ------------------------------------------ |
| 401  | `unauthorized`                                     | sem X-API-Key e sem JWT                    |
| 401  | `token_invalido`                                   | Bearer presente e inválido                 |
| 401  | `colaborador_obrigatorio`                          | veio só a chave de sistema, sem identidade |
| 403  | `colaborador_nao_confere`                          | corpo fala por outra pessoa                |
| 403  | `workspace_nao_resolvido`                          | chamador sem workspace                     |
| 403  | `agente_de_outro_workspace`                        | agente fora do inquilino                   |
| 403  | `agente_nao_publicado`                             | rascunho/arquivado                         |
| 404  | `agente_nao_encontrado`                            | nome/uuid inexistente                      |
| 413  | `payload_grande_demais` / `contexto_grande_demais` | acima de 4 000 caracteres de contexto      |
| 422  | `validation_error`                                 | contrato violado                           |
| 502  | `gateway_recusou` / `gateway_sem_conteudo`         | o gateway negou ou voltou vazio            |
| 500  | `falha_ao_registrar_execucao`                      | não deu para auditar                       |

## Integrando outro sistema (3 passos)

1. Emita uma chave para o sistema em `api_keys` (workspace do Fator X).
2. Copie `src/lib/agentInvoke.ts` (ou chame o endpoint direto) — o JWT do
   colaborador continua sendo o `Authorization`.
3. Embute `AssistenteAgent` na tela, passando `agente`, `sistemaOrigem` e o
   `contexto` da tela.

## O que NÃO está aqui

- Vínculo colaborador ↔ DP V3 (lacuna 1, "grande"): a porta identifica por
  **e-mail corporativo**, o mesmo vínculo já usado pela carteira de créditos.
- Executor de ferramentas (lacuna 4): as ações ainda não são executadas.
- Painéis de observabilidade da porta: as linhas caem em `agent_traces` e já
  aparecem nas telas de traces por agente.
