# E766 — as quatro respostas do plano de IA

Preparado pelo chat do Fator X em 29/12/2026, a pedido do coordenador (mural, linha 4108).
**Nada aqui vale ainda.** O banco nasce desligado (`ia_parametro_estado.para_ligar_em = NULL`): o que está gravado como `resposta_do_plano` é sugestão e `ia_parametro_vigente()` devolve NULL. Só vale depois que o dono decidir e o gestor de TI ligar com motivo.

Migration: `supabase/migrations/20261229181100_parametros_do_plano_de_ia.sql` · Volta: `supabase/rollbacks/20261229181100_parametros_do_plano_de_ia.volta.sql`

---

## 1. Lista de cargos que vale hoje

**A pergunta:** a etapa 260 manda tirar a lista do DP. O DP tem 16 colaboradores de demonstração e 15 cargos genéricos sem ligação com as pessoas; o quadro real nunca foi carregado.

**Resposta proposta:** ler do DP (`origem = 'dp'`) assim que o DP publicar o quadro (`dp_colaborador_id`, `cargo`), como a etapa 142 já prevê. **Até lá, vale a lista do manual do ecossistema** (36 cargos, `origem = 'manual'`), que é o que a D181 já usa.

**Por que é reversível:** `ia_parametro_cargos()` devolve a última versão com origem real. Trocar a lista é gravar outra versão com `origem = 'dp'`; nada é apagado. A carteira de créditos continua lendo `ia_credito_colaborador.cargo`, que o DP alimenta — a mudança é só de qual lista alimenta o molde do cargo, não de quem é dono do dado.

**Forma do valor** (o banco recusa fora disto): `{"cargos": [{"nome", "setor", "coordenacao"}]}`, sem nome repetido, sem setor vazio.

**O que eu não decidi:** os 7 cargos sem agente. O dono já respondeu em 29/12 (D258 e D263) que **os 7 recebem agente** e vai mandar a lista atualizada de cargos e funções. Até a lista chegar, os 7 ficam com o motivo registrado, sem molde.

---

## 2. Pesos da maestria (etapa 466)

**A pergunta:** o método com as três provas foi aprovado em 29/12 (D258), mas faltam os pesos de cada prova.

**Resposta proposta:** três pesos por habilidade, somando **100**:

| Prova | Peso | Leitura |
| --- | --- | --- |
| Treino | 20 | DISC e PNL: o nível sobe com acerto e desce com erro |
| Aplicação | 50 | o que ele faz de verdade nas conversas reais, com o trecho que prova |
| Resultado | 30 | o avanço do cliente por perfil, que o Singu já calcula |

O raciocínio: o cartão mede o que a pessoa **faz**, não o que ela estudou. Aplicação pesa metade porque é a única prova com o trecho que sustenta cada ponto, como a etapa exige ("nota de um vendedor real, com o trecho que sustenta cada ponto"). Resultado pesa menos porque depende do cliente, não só do vendedor.

Habilidades com a mesma nota de 0 a 100: `descoberta`, `proposta`, `objeções`, `fechamento`, `relacionamento`, `produto`.

**Por que é reversível:** cada peso é uma chave em `{"habilidades": [{"habilidade", "pesos": {"treino", "aplicacao", "resultado"}}]}`. Mudar um peso é gravar outra versão. O banco recusa se a soma não fechar 100, então nunca entra habilidade com nota sem sentido. Sem prova mínima no mês, o cartão continua dizendo que não há dado — o peso não inventa nota.

---

## 3. Procedimentos da Visão que o agente acompanha primeiro (etapa 474)

**A pergunta:** faltam quais procedimentos acompanhar primeiro.

**Resposta proposta:** começar pelos **dois que já têm câmera e responsável nomeados no manual**, e só depois abrir os outros:

| Procedimento | Passos que o agente confere | Avisa |
| --- | --- | --- |
| Selagem e shrink do manuseio | kit montado, primeiro kit aprovado antes do lote, START/STOP em cada tarefa | Coordenadora de Manuseio (Ana Maria) |
| Triagem antes da gravação | material liberado pela triagem, peça piloto aprovada, lote liberado | Coordenador de Gravação |

Os dois já existem como etapa no Manual (P33 e a triagem da gravação), então o agente tem contra o que comparar; não é preciso inventar procedimento novo. Em seguida, gravação por técnica (Hot Stamping, UV Digital, Laser, Bordado), que é onde o manual tem mais detalhe.

**Por que é reversível:** `{"procedimentos": [{"procedimento", "passos": [...], "avisa"}]}`. Acrescentar ou trocar procedimento é versão nova. O banco recusa procedimento sem passo nomeado ou sem responsável pelo aviso — o aviso nunca sai para ninguém genérico.

**O que eu não decidi:** ligar a Visão à porta depende da etapa 330 e do dono (D170). Aqui só se escolhe **por onde começar**, não se autoriza o processamento de quadro (alto volume, depende da etapa 016).

---

## 4. Teto de alertas por conversa do copiloto (etapa 401)

**A pergunta:** 53.365 de 79.276 apontamentos do copiloto são alertas (dois terços). Falta combinar um teto para o copiloto herdado não virar ruído.

**Resposta proposta:** **3 alertas por conversa**, com o resto juntado num resumo.

| Campo | Valor proposto | Por quê |
| --- | --- | --- |
| `alertas_por_conversa` | 3 | com dois terços de ruído, três é o que um vendedor lê sem parar o atendimento |
| `ao_passar` | `junta_num_resumo` | nada é perdido: o que passar vira uma linha "mais N alertas" |

As outras opções, se o dono preferir: `segura_e_avisa` (para de emitir e avisa o coordenador) ou `descarta_os_extras` (joga fora — **não recomendo**, perde sinal).

**Por que é reversível:** `{"alertas_por_conversa": 3, "ao_passar": "..."}`. É número inteiro de 0 a 100; trocar é versão nova. O teto é lido por `ia_parametro_vigente('copiloto_teto_alertas')`, então mudar o número não exige publicar código.

**O que mede depois:** a etapa 401 exige o teto "combinado e medido em ensaio" — depois de ligar, reler a mesma proporção (alertas ÷ apontamentos) em `usage_records` e comparar com os 53.365 de 79.276 de hoje.

---

## O que eu preciso que o coordenador decida

Uma linha por item basta (`1 sim`, `2 aplicação 40 / resultado 40`, `4 teto 5`, etc.):

1. **Cargos:** confirma "vale a lista do manual até o DP ter o quadro real"?
2. **Maestria:** confirma treino 20 / aplicação 50 / resultado 30, ou o dono quer outra divisão?
3. **Visão:** confirma selagem e triagem como os dois primeiros?
4. **Teto:** confirma 3 por conversa com resumo, ou prefere outro número?

Com a resposta, o chat do Fator X grava a versão com `origem = 'banco'` e liga com `ia_parametros_ligar(true, motivo)` — a partir daí vale de verdade, e cada mudança futura fica no histórico com motivo.