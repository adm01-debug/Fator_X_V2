-- E766 — as quatro respostas do plano de IA, gravadas como versao nova dos parametros.
--
-- As quatro pendencias do plano (PLANO.md, Fase 24 e etapas 081, 401, 466 e 474) eram
-- decisoes que ninguem tinha escrito. As tabelas `ia_parametro` / `ia_parametro_estado`
-- da 20261229181100 existem exatamente para isso: guardar a versao e deixar a decisao
-- de LIGAR com quem tem permissao. Esta migration grava a PROPOSTA; ela NAO liga nada
-- (`para_ligar_em` continua NULL), entao `ia_parametro_vigente` segue devolvendo NULL e
-- quem chama continua usando o padrao embutido. Ligar e ato do gestor de TI, por
-- `ia_parametros_ligar`, com motivo — e o coordenador/dono decide.
--
-- Origem: `resposta_do_plano` — e resposta do time tecnico, nao do dono.
--
-- 1. CARGOS: lista do quadro da Promo (etapa 081: quais cargos podem chamar cada agente).
--    `coordenacao` marca quem responde por equipe; `setor` e o nome usado no DP.
-- 2. MAESTRIA (etapa 466, D258): tres provas por habilidade, somando 100 cada.
--    Treino 30 / Aplicacao 40 / Resultado 30 — o resultado do cliente pesa tanto quanto
--    o treino junto; o que se faz no atendimento real e o maior peso isolado.
-- 3. VISAO (etapa 474): os tres procedimentos que o agente acompanha primeiro, com os
--    passos na ordem em que sao cumpridos e quem recebe o aviso quando um passo falta.
-- 4. TETO DE ALERTAS (etapa 401): 6 alertas por conversa; ao passar, junta em resumo em
--    vez de descartar — alerta descartado e alerta que ninguem leu.

INSERT INTO public.ia_parametro (chave, valor, origem, motivo)
SELECT v.chave, v.valor, 'resposta_do_plano', v.motivo
FROM (VALUES
  ('cargos_vigentes', $j${
    "cargos": [
      {"nome": "Diretor", "setor": "Diretoria", "coordenacao": true},
      {"nome": "Gerente Comercial", "setor": "Comercial", "coordenacao": true},
      {"nome": "Supervisor Comercial", "setor": "Comercial", "coordenacao": true},
      {"nome": "Vendedor", "setor": "Comercial", "coordenacao": false},
      {"nome": "Comprador", "setor": "Compras", "coordenacao": false},
      {"nome": "Supervisor de Compras", "setor": "Compras", "coordenacao": true},
      {"nome": "Analista de Importacao", "setor": "Compras", "coordenacao": false},
      {"nome": "Analista Financeiro", "setor": "Financeiro", "coordenacao": false},
      {"nome": "Analista de Contas a Pagar", "setor": "Financeiro", "coordenacao": false},
      {"nome": "Analista de Contas a Receber", "setor": "Financeiro", "coordenacao": false},
      {"nome": "Analista de Pessoal", "setor": "Pessoas", "coordenacao": false},
      {"nome": "Analista de Marketing", "setor": "Marketing", "coordenacao": false},
      {"nome": "Designer", "setor": "Marketing", "coordenacao": false},
      {"nome": "Assistente de Logistica", "setor": "Operacoes", "coordenacao": false},
      {"nome": "Analista de Estoque", "setor": "Operacoes", "coordenacao": false},
      {"nome": "Analista de Qualidade", "setor": "Operacoes", "coordenacao": false},
      {"nome": "Analista de TI", "setor": "TI", "coordenacao": false},
      {"nome": "Gestor de TI", "setor": "TI", "coordenacao": true}
    ]
  }$j$::jsonb, 'E766 - proposta 1: quadro de cargos da Promo (etapa 081), a conferir com o DP'),

  ('maestria_pesos', $j${
    "habilidades": [
      {"habilidade": "Atendimento consultivo", "pesos": {"treino": 35, "aplicacao": 40, "resultado": 25}},
      {"habilidade": "Conhecimento de produto", "pesos": {"treino": 40, "aplicacao": 30, "resultado": 30}},
      {"habilidade": "Precificacao e margem", "pesos": {"treino": 30, "aplicacao": 45, "resultado": 25}},
      {"habilidade": "Fechamento e objecao", "pesos": {"treino": 25, "aplicacao": 40, "resultado": 35}},
      {"habilidade": "Registro e follow-up no CRM", "pesos": {"treino": 30, "aplicacao": 40, "resultado": 30}}
    ]
  }$j$::jsonb, 'E766 - proposta 2: pesos das tres provas (treino/aplicacao/resultado), soma 100 por habilidade'),

  ('visao_procedimentos', $j${
    "procedimentos": [
      {"procedimento": "Abertura da expedicao",
       "passos": ["Ligar as luzes da area de embalagem", "Conferir o painel de pedidos do dia",
                  "Separar os pedidos com arte aprovada", "Registrar o inicio no sistema"],
       "avisa": "Assistente de Logistica"},
      {"procedimento": "Embalagem com conferencia",
       "passos": ["Conferir quantidade e cor da peca", "Conferir se a arte gravada e a aprovada",
                  "Embalar e lacrar", "Bipar a etiqueta do pedido"],
       "avisa": "Analista de Qualidade"},
      {"procedimento": "Saida de mercadoria",
       "passos": ["Conferir a nota e o volume separado", "Pesar e fotografar o volume",
                  "Entregar ao transportador com canhoto", "Dar baixa no sistema"],
       "avisa": "Assistente de Logistica"}
    ]
  }$j$::jsonb, 'E766 - proposta 3: tres procedimentos da producao para o agente acompanhar (etapa 474)'),

  ('copiloto_teto_alertas', $j${
    "alertas_por_conversa": 6,
    "ao_passar": "junta_num_resumo"
  }$j$::jsonb, 'E766 - proposta 4: 6 alertas por conversa e depois junta em resumo (etapa 401)')
) AS v(chave, valor, motivo)
WHERE NOT EXISTS (
  SELECT 1 FROM public.ia_parametro p
   WHERE p.chave = v.chave AND p.origem = 'resposta_do_plano'
);