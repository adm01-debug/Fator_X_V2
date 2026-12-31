-- Volta de 20261231140000_respostas_do_plano_de_ia.sql (E766).
-- Fica fora de supabase/migrations de proposito: desfazer nunca entra na pasta que o fluxo aplica.
--
-- A migration so INSERE ate quatro linhas em public.ia_parametro, cada uma com o motivo fixo abaixo.
-- O desfazer tira APENAS essas linhas, e so se continuarem exatamente como a migration as gravou:
-- mesmo valor (jsonb literal copiado da migration), origem 'resposta_do_plano' e o motivo exato.
-- Se alguem mudou o valor, a origem, o motivo, ou a linha sumiu, RECUSA com mensagem e NAO apaga nada.
-- Repetir o desfazer nao faz nada (idempotente: as linhas ja nao existem com aquele motivo).
-- A migration nao escreveu em ia_parametro_estado, nao criou funcao/regra/grant: nada disso e tocado aqui.

DO $volta$
DECLARE
  v_chaves text[] := ARRAY['cargos_vigentes', 'maestria_pesos', 'visao_procedimentos', 'copiloto_teto_alertas'];
  v_motivos text[] := ARRAY[
    'E766 - proposta 1: quadro de cargos da Promo (etapa 081), a conferir com o DP',
    'E766 - proposta 2: pesos das tres provas (treino/aplicacao/resultado), soma 100 por habilidade',
    'E766 - proposta 3: tres procedimentos da producao para o agente acompanhar (etapa 474)',
    'E766 - proposta 4: 6 alertas por conversa e depois junta em resumo (etapa 401)'
  ];
  -- valor literal gravado pela migration, na mesma ordem de v_chaves
  v_esperado jsonb[] := ARRAY[
    $j${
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
  }$j$::jsonb,
    $j${
    "habilidades": [
      {"habilidade": "Atendimento consultivo", "pesos": {"treino": 35, "aplicacao": 40, "resultado": 25}},
      {"habilidade": "Conhecimento de produto", "pesos": {"treino": 40, "aplicacao": 30, "resultado": 30}},
      {"habilidade": "Precificacao e margem", "pesos": {"treino": 30, "aplicacao": 45, "resultado": 25}},
      {"habilidade": "Fechamento e objecao", "pesos": {"treino": 25, "aplicacao": 40, "resultado": 35}},
      {"habilidade": "Registro e follow-up no CRM", "pesos": {"treino": 30, "aplicacao": 40, "resultado": 30}}
    ]
  }$j$::jsonb,
    $j${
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
  }$j$::jsonb,
    $j${
    "alertas_por_conversa": 6,
    "ao_passar": "junta_num_resumo"
  }$j$::jsonb
  ];
  v_i        int;
  v_linha    record;
  v_mudadas  text[] := ARRAY[]::text[];
  v_apagadas int;
  v_total    int := 0;
BEGIN
  -- 0. Ja desfeito por inteiro (nenhuma linha da proposta desta migration existe mais): nada a fazer.
  IF NOT EXISTS (
    SELECT 1 FROM public.ia_parametro p
     WHERE p.chave = ANY (v_chaves) AND p.motivo = ANY (v_motivos)
  ) THEN
    RAISE NOTICE 'volta da 20261231140000: nada a fazer (propostas ja desfeitas).';
    RETURN;
  END IF;

  -- 1. Confere as quatro antes de apagar qualquer uma.
  FOR v_i IN 1..4 LOOP
    SELECT p.id, p.valor, p.origem INTO v_linha
      FROM public.ia_parametro p
     WHERE p.chave = v_chaves[v_i] AND p.motivo = v_motivos[v_i]
     LIMIT 1;
    IF NOT FOUND THEN
      -- linha da proposta ausente mas ainda ha outra da mesma migration: estado parcial, recusa
      v_mudadas := array_append(v_mudadas, v_chaves[v_i] || ' (linha da proposta ausente)');
      CONTINUE;
    END IF;
    IF v_linha.origem <> 'resposta_do_plano' THEN
      v_mudadas := array_append(v_mudadas, v_chaves[v_i] || ' (origem mudou para ' || v_linha.origem || ')');
    END IF;
    IF v_linha.valor IS DISTINCT FROM v_esperado[v_i] THEN
      v_mudadas := array_append(v_mudadas, v_chaves[v_i] || ' (valor mudou depois da migration)');
    END IF;
  END LOOP;

  IF array_length(v_mudadas, 1) IS NOT NULL THEN
    RAISE EXCEPTION
      'volta da 20261231140000 recusada: % — nada foi apagado. Resolva estas linhas antes de desfazer.',
      array_to_string(v_mudadas, '; ');
  END IF;

  -- 2. Ninguem mudou: apaga so a linha do motivo exato gravado pela migration.
  FOR v_i IN 1..4 LOOP
    DELETE FROM public.ia_parametro p
     WHERE p.chave = v_chaves[v_i]
       AND p.origem = 'resposta_do_plano'
       AND p.motivo = v_motivos[v_i]
       AND p.valor = v_esperado[v_i];
    GET DIAGNOSTICS v_apagadas = ROW_COUNT;
    v_total := v_total + v_apagadas;
  END LOOP;

  -- 3. Prova: das quatro chaves nao sobrou linha de proposta desta migration.
  SELECT count(*) INTO v_apagadas
    FROM public.ia_parametro p
   WHERE p.chave = ANY (v_chaves) AND p.motivo = ANY (v_motivos);
  IF v_apagadas > 0 THEN
    RAISE EXCEPTION
      'volta da 20261231140000: sobraram % linha(s) da proposta depois do desfazer.', v_apagadas;
  END IF;

  RAISE NOTICE 'volta da 20261231140000: % linha(s) da proposta apagadas.', v_total;
END $volta$;
