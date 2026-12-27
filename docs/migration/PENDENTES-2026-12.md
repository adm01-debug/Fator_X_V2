# Mudanças de banco pendentes (dezembro/2026)

Nada aqui foi aplicado em produção. Aplicar **todas juntas, na ordem do nome do arquivo** (o agente
cuida disso, com a sua aprovação). Testado em uma cópia descartável (PostgreSQL 16; a produção é 17).

**Atenção: juntar estas migrations na `main` já as aplica no banco** (integração do Supabase com o GitHub;
as 3 da PR #672 foram aplicadas assim em 27/12). A PR de banco fica em rascunho e só entra com o seu sim.

A `20261223180500` tem número anterior ao último aplicado. Ela precisa ficar com esse número (a
`20261223181000` depende dela em banco novo) e, em produção, as colunas já existem. Antes de juntar, o agente
confere se a integração aceita arquivo fora de ordem; se não, registra essa versão como já aplicada.

## O que você precisa decidir antes

1. **Menos gente com poder.** Papéis globais, créditos de IA e modelo público passam a ser só do admin da
   plataforma (hoje há admins de workspace fora dessa lista). Leitor/auditor deixa de gravar (hoje: nenhum).
2. **Orçamento passa a bloquear de verdade.** Workspace acima do limite com bloqueio ligado tem os agentes
   pausados sozinhos (hoje: nenhum orçamento cadastrado).
3. **Dois segredos no cofre** (`slack_notify_secret`, `whatsapp_router_token`), com o mesmo valor das funções
   no servidor. Sem eles o aviso no Slack e a resposta automática do WhatsApp não funcionam. Só falta você
   autorizar o cadastro.
4. **Histórico antigo de auditoria segue invisível** para admins de workspace (803 registros sem workspace
   válido). Se precisar vê-los, é uma tela nova só para admin da plataforma.
5. **Ligar o envio automático das cadências de vendas.** A cada 15 minutos as etapas vencidas seriam
   executadas sozinhas e as de Slack enviadas de verdade (hoje: nenhuma cadência cadastrada). Fica fora deste
   pacote, no ramo `claude/feat-agenda-cadencias-261227-1655`, e só entra com o seu sim e depois que o executor corrigido (e-mail e
   WhatsApp não contam como enviados) estiver na `main`.

As telas "Permissões da função" e "Créditos de IA" já foram ajustadas nesta branch e restringem o acesso
assim que publicadas, mesmo antes do banco.

## Lista

Arquivo = número inicial do nome em `supabase/migrations/`.

| Arquivo | O que muda no negócio | Risco | Você decide/faz | Ordem |
|---|---|---|---|---|
| 20261223180500 | Banco novo (teste ou restauração) volta a ser montado sem erro; nada muda na produção. | baixo | — | antes de todas |
| 20261227140000 | Voltar a gravar trechos de documentos para a busca. | baixo | — | — |
| 20261227140100 | Visitante sem login deixa de poder chamar a troca de permissões. | baixo | — | — |
| 20261227160000 | Só administrador cria ou move chave de API. | baixo | — | — |
| 20261228100000 | Usuário comum não consegue mais apagar histórico técnico. | baixo | — | — |
| 20261228100100 | Chaves salvas na tela passam a chegar corretas ao provedor de IA e WhatsApp. | médio | — | — |
| 20261228100200 | Ninguém consegue se dar o papel de admin da plataforma. | baixo | — | antes de 300200 e 400900 |
| 20261228100300 | Trocar o papel de um membro passa a funcionar e admins ganham o registro que faltava. | médio | — | — |
| 20261228100400 | Leitor e auditor não gravam mais. | médio | Decisão 1 | — |
| 20261228100500 | A busca do caderno volta a trazer resultados. | baixo | — | 180500 |
| 20261228100600 | A tela de SLO mostra números reais em vez de quebrar. | baixo | — | — |
| 20261228100800 | O alerta de crescimento anormal do banco passa a disparar. | baixo | — | antes de 300800 |
| 20261228100900 | Liga rotinas de consultas lentas, status de segredos e checagem mensal do banco. | baixo | — | — |
| 20261228101000 | Um usuário não consegue esgotar o limite de uso de outro. | baixo | — | — |
| 20261228101100 | A central de ajuda publicada abre sem login. | médio | Publica conteúdo para qualquer visitante | 180500 |
| 20261228101200 | Histórico de coleta de skills só para a plataforma. | baixo | — | — |
| 20261228101300 | O banco recusa status de agente inválido. | baixo | — | — |
| 20261228101400 | Disparo manual de cadência processa só o próprio workspace. | baixo | — | — |
| 20261228101500 | Remove uma busca antiga sem uso. | baixo | — | — |
| 20261228200200 | Membro comum não altera o cadastro de permissões. | baixo | — | junto de 300000 |
| 20261228200300 | Publicar ou implantar agente passa a exigir a permissão de implantação. | médio | Decisão 1 | antes de 300400 |
| 20261228200400 | Regras de alerta com p99 e taxa passam a ser salvas. | baixo | — | antes de 300600 |
| 20261228200500 | Ninguém lê nem pontua habilidades de agente de outro workspace. | baixo | — | — |
| 20261228200600 | Só admin da plataforma publica modelo para todos. | baixo | Decisão 1 | — |
| 20261228200700 | A tela de auditoria passa a registrar ações novas com o workspace certo. | médio | Decisão 4 | junto de 400900 |
| 20261228200800 | Liga o cálculo diário de custo e o alerta de gasto fora do padrão. | baixo | — | — |
| 20261228200900 | Aviso no Slack ao fim de execuções passa a sair. | médio | Decisão 3 | — |
| 20261228201000 | Confere todo dia se o banco está pronto para o mês seguinte. | baixo | — | — |
| 20261228300000 | Só admin da plataforma muda papéis globais. | médio | Decisão 1 | publicar a tela junto |
| 20261228300200 | Painel de créditos de IA só para admin da plataforma. | médio | Decisão 1 | publicar a tela junto |
| 20261228300300 | A tela de auditoria passa a mostrar o que de fato é gravado. | baixo | — | junto de 400900 |
| 20261228300400 | Colocar agente em produção exige permissão também no banco. | médio | Decisão 1 | depois de 200300 |
| 20261228300500 | Orçamento é conferido a cada 15 minutos e pausa agentes acima do limite. | alto | Decisão 2 | junto de 400300 |
| 20261228300600 | As regras de alerta cadastradas passam a ser avaliadas a cada 5 minutos. | baixo | — | depois de 200400 |
| 20261228300800 | Testes de saúde param de falhar à toa. | baixo | — | depois de 100800 |
| 20261228301000 | A mesma mensagem de WhatsApp não é gravada duas vezes. | baixo | — | — |
| 20261228301100 | A busca por significado em documentos e memórias passa a funcionar. | médio | — | — |
| 20261228301200 | Confirma que os status de avaliação gravados são válidos. | baixo | — | — |
| 20261228400000 | Só dono ou admin registra passo de simulação de desastre. | baixo | — | — |
| 20261228400200 | Visitante sem login não consulta mais os indicadores de SLO. | baixo | — | — |
| 20261228400300 | Todo consumo de IA entra no orçamento e usuários não alteram nem apagam registros de consumo. | alto | Decisão 2 | junto de 300500 |
| 20261228400500 | Alertas repetidos viram um só; os milhares antigos são fechados (nada é apagado). | médio | — | — |
| 20261228400600 | Avisa no Slack quando uma rotina automática falha. | baixo | — | — |
| 20261228400700 | Liga os lembretes de prazo e revisão da LGPD (não apaga dados). | baixo | — | — |
| 20261228400800 | Resposta automática do WhatsApp volta a funcionar, só para mensagem recebida de verdade. | médio | Decisão 3 | — |
| 20261228400900 | A trilha de auditoria fica legível pelos admins e ninguém a apaga por fora. | médio | Decisão 4 | junto de 200700 |
| 20261228401000 | Cria permissões que as telas de ferramentas, integrações e Oracle já pediam. | baixo | — | — |
| 20261228401100 | O banco passa a aceitar aprovação "rejeitada". | baixo | A tela ainda grava "falhou"; ajuste posterior | — |
| 20261228401200 | Corrige texto de erro e deixa o dono do workspace ensinar o agente. | baixo | — | — |
| 20261228401300 | Consultas ficam mais rápidas (índices). | baixo | — | — |
| 20261228401400 | Alteração ou remoção na auditoria passa a ser detectável. | médio | — | depois de 200700 |
| 20261228500100 | Só promove vencedor de teste A/B com diferença comprovada. | baixo | — | depois de 20261226160700 (já aplicada) |
| 20261228500200 | O áudio do podcast passa a ser salvo e a equipe do workspace consegue ouvir; apagar é do autor ou do admin. | baixo | — | gerar o podcast também depende de ajuste na função |
| 20261228500300 | Avisos e listas passam a atualizar sozinhos na tela, sem recarregar. | baixo | — | — |
| 20261228500400 | Admin da plataforma passa a ver e resolver os alertas de segurança gerais (6.600 hoje invisíveis). | baixo | — | — |
| 20261228500500 | Workflow com aprovação humana consegue ficar aguardando a aprovação. | baixo | — | depois de 401100 |
| 20261229400100 | O despachante de eventos do CRM passa a conseguir chamar a função; nada é enviado até o segredo `eventos_cron_secret` ser cadastrado. | baixo | — | ligar o envio é decisão do dono |
| 20261229500100 | Tabelas internas passam a declarar que o app não as acessa (o acesso não muda). | baixo | — | — |
