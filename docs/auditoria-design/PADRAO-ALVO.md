# Padrão-alvo — Fator X V2

Decidido a partir do que já predomina no código, para chegar à consistência com a menor mudança. Os números de partida estão em [`AUDITORIA.md`](AUDITORIA.md). As etapas que levam até aqui estão em [`PLANO-150.md`](PLANO-150.md).

**Nada aqui está no código ainda.** Contrastes foram calculados pela fórmula da WCAG a partir dos valores de cor; precisam de conferência na tela quando cada etapa for feita.

## 1. Tela aprovada

Uma tela só está pronta quando passa em tudo, em 375, 1366 e 1920 px, com dado normal e com dado extremo (nome de 80 caracteres, valor de 9 dígitos, lista vazia, 1 item, centenas de itens):

1. **Sem quebra:** nada estoura, corta, sobrepõe ou faz a página rolar para o lado.
2. **Sem vazio:** o conteúdo ocupa a largura útil; cartão e janela têm o tamanho do conteúdo; lista vazia diz o próximo passo.
3. **Na proporção:** o maior elemento é o mais importante para a tarefa.
4. Em 1366×768, o primeiro dado útil aparece sem rolar e a tabela mostra ao menos 8 linhas.

## 2. Regra comum (serve para os outros sistemas)

### 2.1 Texto

Oito papéis. Tela de trabalho usa até `text-title-lg` no título e `text-hero` em número. `text-body-lg` e `text-hero-lg` são só de vitrine.

| Papel (classe)  | Tamanho / linha | Peso | Entrelinha de letra | Uso                                           |
| --------------- | --------------- | ---: | ------------------- | --------------------------------------------- |
| `text-caption`  | 12 px / 1,4     |  400 | normal              | apoio, data, etiqueta, legenda                |
| `text-body`     | 14 px / 1,5     |  400 | normal              | corpo, tabela, botão, campo, menu             |
| `text-body-lg`  | 16 px / 1,6     |  400 | normal              | corpo em vitrine; campo no celular            |
| `text-title-sm` | 16 px / 1,35    |  600 | −0,01em             | título de cartão e de grupo                   |
| `text-title`    | 20 px / 1,3     |  600 | −0,015em            | título de janela e de bloco grande            |
| `text-title-lg` | 24 px / 1,25    |  700 | −0,02em             | **título de página**                          |
| `text-hero`     | 32 px / 1,15    |  700 | −0,025em            | número de destaque (teto em tela de trabalho) |
| `text-hero-lg`  | 40 px / 1,1     |  700 | −0,03em             | vitrine: login e central de ajuda             |

- `text-meta` e `text-body-sm` continuam existindo como **apelidos** de `text-caption` e `text-body`. Assim 6 mil usos mudam em um arquivo, sem mexer nas telas.
- Tamanho fixo: não cresce com a largura da tela. Nada abaixo de 12 px. Campo com 16 px no celular.
- Número em coluna: `text-numeric` (algarismos de mesma largura) e alinhado à direita.
- Linha de leitura entre 50 e 75 caracteres (`max-w-prose`).
- Caixa alta só em sigla. Rótulo e título usam só a primeira letra maiúscula.

### 2.2 Espaço

Grade de 4 px. Escala: **4, 8, 12, 16, 24, 32, 48, 64** (`1, 2, 3, 4, 6, 8, 12, 16` no Tailwind).

| Onde                       | Valor                                           |
| -------------------------- | ----------------------------------------------- |
| Página                     | 16 px no celular, 24 px a partir de 768 px      |
| Largura máxima do conteúdo | 1.400 px, centralizada, igual em todas as telas |
| Entre blocos da página     | 24 px                                           |
| Dentro do cartão           | 16 px (denso) ou 24 px (padrão)                 |
| Entre campos               | 16 px; rótulo e campo, 8 px                     |
| Entre botões               | 8 px                                            |

Meio-passo (`gap-1.5`, 6 px) só entre ícone e texto dentro de etiqueta.

### 2.3 Proporção e controles

| Item                      | Medida                                                                                                    |
| ------------------------- | --------------------------------------------------------------------------------------------------------- |
| Botão e campo             | 32 px em tabela densa, 36 px em barra de ferramentas, 40 px em formulário. Na mesma linha, a mesma altura |
| Toque (celular e tablet)  | área de 44×44 px                                                                                          |
| Alvo mínimo com mouse     | 24×24 px                                                                                                  |
| Ícone ao lado de texto    | 16 px                                                                                                     |
| Ícone de ação solto       | 20 px; teto de 24 px                                                                                      |
| Ilustração de lista vazia | ícone de 24 px em círculo de 48 px                                                                        |
| Linha de tabela           | 40 px; 56 px quando há dois níveis de texto                                                               |
| Cabeçalho de página       | até 96 px: trilha, título de 24 px, uma frase de apoio, ações à direita                                   |
| Janela                    | 480 px (confirmação), 640 px (formulário), 960 px (tabela ou comparação)                                  |

### 2.4 Forma, camada e movimento

| Item      | Valores                                                                                                                                                                                    |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Raio      | 8 px (`rounded-md`: etiqueta, item de menu) · 10 px (`rounded-lg`: botão, campo, cartão) · 12 px (`rounded-xl`: janela, painel) · `rounded-full` (avatar, interruptor, etiqueta de estado) |
| Sombra    | `shadow-nexus-sm` cartão · `shadow-nexus-md` menu e dica · `shadow-nexus-lg` janela                                                                                                        |
| Borda     | 1 px, cor `border`; em campo, cor `input`                                                                                                                                                  |
| Camada    | `z-sticky` 10 · `z-header` 20 · `z-drawer` 40 · `z-modal` 50 · `z-toast` 60 · `z-tour` 70                                                                                                  |
| Movimento | 150 ms (passar o mouse) · 200 ms (abrir) · 250 ms (painel), curva `cubic-bezier(0.4, 0, 0.2, 1)`; desligado quando a pessoa pede menos movimento                                           |

### 2.5 Comportamento

- **Hierarquia de botão:** um primário por tela. Secundário = contorno. Terciário = sem borda. Destrutivo = vermelho, nunca o mais forte de uma lista.
- **Ação visível:** nada que só apareça ao passar o mouse.
- **Consulta:** sempre quatro situações — carregando (esqueleto), vazio (com o próximo passo), erro (com "Tentar de novo") e dado. Erro nunca vira vazio.
- **Ação:** confirma sucesso ou falha. Falha diz o que não deu certo e o que fazer.
- **Destrutiva:** `ConfirmDialog` citando o nome do item.
- **Botão desativado:** diz ao lado o que falta.
- **Formulário:** rótulo sempre visível, obrigatório marcado com `*`, erro abaixo do campo.
- **Tabela:** texto à esquerda, número à direita, cabeçalho fixo, texto longo cortado com dica ao passar o mouse.
- **Barra de abas:** uma linha; se não couber, rola dentro da própria barra.
- **Estado:** cor + ícone ou texto; nunca só cor.
- **Foco:** anel de 2 px em `ring`, sem mudar o canto do elemento.

### 2.6 Texto de interface

- Português, só a primeira letra maiúscula, verbo no botão.
- Data `dd/mm/aaaa`, hora `HH:mm`, número `1.234,56`, moeda `R$ 1.234,56` ou `US$ 1.234,56`.
- Erro: "Não foi possível excluir o fluxo. Tente de novo."

| Conceito                     | Nome único                |
| ---------------------------- | ------------------------- |
| Some do banco / sai da lista | **Excluir** / **Remover** |
| Automação em passos          | **Fluxo**                 |
| Pôr no ar                    | **Publicar**              |
| Execução registrada          | **Execução**              |
| Modelo pronto                | **Modelo**                |
| Papel de acesso              | **Papel**                 |
| Voltar a uma versão          | **Restaurar**             |
| Orçamento, budget            | **Orçamento**             |
| Tool                         | **Ferramenta**            |
| Baixar arquivo               | **Exportar**              |
| Repetir após erro            | **Tentar de novo**        |

Ficam em inglês, por serem nome técnico corrente: prompt, token, skill, webhook, API, SLO.

## 3. Próprio deste sistema (não muda)

- **Identidade:** tema escuro azul-noite como padrão, azul como cor de ação no escuro e violeta no claro, degradê azul→verde da marca.
- **Fontes:** Inter na interface; Space Grotesk em título e número de destaque (já é da marca); JetBrains Mono só em código e identificador. Pesos: 400, 500, 600 e 700.
- **Degradê:** só no botão primário e no logotipo. Título de página usa a cor de texto.

### 3.1 Cor em duas camadas

Primitiva (`--nexus-*`, já existe) → semântica (o que a tela usa). Mudam só os valores que hoje reprovam em contraste.

| Token semântico          | Escuro: hoje → alvo           | Claro: hoje → alvo            | Contraste no alvo (escuro / claro) |
| ------------------------ | ----------------------------- | ----------------------------- | ---------------------------------- |
| `primary-foreground`     | branco → `230 33% 5%`         | branco (fica)                 | 6,94 / 5,78                        |
| `accent-foreground`      | branco → `230 33% 5%`         | branco → `220 25% 10%`        | 9,29 / 8,05                        |
| `destructive`            | `0 72% 55%` → `0 75% 60%`     | `0 72% 55%` → `0 72% 48%`     | 5,18 / 5,24                        |
| `destructive-foreground` | branco → `230 33% 5%`         | branco (fica)                 | 5,18 / 5,24                        |
| `input` (borda de campo) | `235 30% 17%` → `235 20% 45%` | `220 15% 88%` → `220 15% 58%` | 3,14 / 3,27                        |
| `success` (novo)         | `142 50% 56%`                 | `142 60% 30%`                 | 8,90 / 5,34                        |
| `warning` (novo)         | `48 95% 55%`                  | `35 90% 30%`                  | 12,49 / 5,82                       |
| `info` (novo)            | `214 100% 65%`                | `214 85% 45%`                 | 6,64 / 5,43                        |
| `nexus-purple`           | `280 55% 55%` → `280 55% 60%` | fica                          | 4,85 / 4,55                        |
| `nexus-cyan`             | fica                          | `185 80% 55%` → `188 85% 28%` | 11,55 / 5,47                       |
| fim do degradê           | fica                          | `200 80% 55%` → `200 80% 35%` | 9,29 / 5,38                        |

Contraste de texto medido sobre o cartão, ou do texto sobre a própria cor nos `-foreground`. Texto suave não recebe opacidade abaixo de 80%.

## 4. Migração: valor atual → token

| Hoje                                               |              Usos | Passa a ser                                              |
| -------------------------------------------------- | ----------------: | -------------------------------------------------------- |
| `text-meta` (11 px)                                |             4.944 | 12 px, pelo próprio token                                |
| `text-body-sm` (13 px)                             |             1.415 | 14 px, pelo próprio token                                |
| `text-[8px]`, `text-[9px]`, `text-[10px]`          |        205 linhas | `text-caption`                                           |
| `text-ui` (15 px)                                  |                 2 | `text-body font-medium`                                  |
| `text-3xl sm:text-4xl lg:text-5xl` em título       | 109 telas a 48 px | `text-title-lg`                                          |
| `text-3xl` em título de página                     |                19 | `text-title-lg`                                          |
| `text-4xl`, `text-5xl` em número                   |                 — | `text-hero`                                              |
| `text-2xl` do `CardTitle`                          |      1 componente | `text-title-sm`                                          |
| `font-black`, `font-extrabold`                     |        287 linhas | `font-bold`                                              |
| `text-nexus-primary`                               |                25 | `text-primary`                                           |
| `text-nexus-success`, `text-success`               |                15 | `text-success` (passa a existir)                         |
| `text-nexus-warning`, `text-warning`, `bg-warning` |                42 | `text-warning`, `bg-warning` (passam a existir)          |
| `nexus-danger`                                     |                 5 | `destructive`                                            |
| `to-primary-glow`                                  |                 4 | sem degradê, cor de texto                                |
| `max-w-[1440px]`, `[1200px]`, `[1600px]`           |                28 | `max-w-[1400px]`                                         |
| `p-10`                                             |        146 linhas | `p-4 md:p-6`                                             |
| `rounded-2xl`, `rounded-3xl`, `rounded-[…]`        |        299 linhas | `rounded-xl`                                             |
| `shadow-nexus-xl`, `shadow-nexus-2xl`              |         98 linhas | `shadow-nexus-sm` em cartão, `shadow-nexus-lg` em janela |
| `duration-300`, `500`, `700`, `1000`               |        172 linhas | `duration-200`                                           |
| Ícone de 8 a 14 px (`h-2` a `h-3.5`)               |      1.759 linhas | `h-4 w-4`                                                |
| Ícone de cabeçalho de 80 px (`h-20 w-20`)          |         24 linhas | retirar, ou 24 px                                        |
| `z-[100]`, `z-[9999]`, `z-[60]`                    |                 4 | escala nomeada                                           |
| Botão `lg` (44 px)                                 |                 — | 40 px; 44 px só no toque                                 |
| `.nexus-card`                                      |               325 | `Card`                                                   |
| `window.confirm()`                                 |                36 | `ConfirmDialog`                                          |
| `toFixed()` em tela                                |               422 | `src/lib/format.ts` (a criar)                            |

"Linhas" é a contagem de linhas do código em que a classe aparece; uma linha pode ter mais de um uso.
