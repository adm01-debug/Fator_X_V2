/**
 * Radar de concorrentes — regras da lista de fontes monitoradas que a tela usa antes de
 * chamar o banco. Quem garante as regras é o banco
 * (migration 20261230124000_radar_fontes_monitoradas); aqui ficam os rótulos, o padrão por
 * tipo, a limpeza de endereço e a leitura de uma lista colada.
 */

export type RadarFonteTipo =
  'concorrente_nacional' | 'concorrente_externo' | 'fornecedor' | 'feira' | 'associacao';

export type RadarFonteEstado = 'ativo' | 'pausado' | 'retirado';

export type RadarColeta =
  | 'coleta_postagens'
  | 'coleta_marcados'
  | 'coleta_comentarios'
  | 'coleta_seguidos'
  | 'coleta_seguidores'
  | 'coleta_linkedin'
  | 'coleta_site';

export type RadarEndereco = 'instagram' | 'linkedin' | 'site';

export interface RadarFonte extends Record<RadarColeta, boolean> {
  id: string;
  nome: string;
  tipo: RadarFonteTipo;
  instagram: string | null;
  linkedin: string | null;
  site: string | null;
  singu_concorrente_id: string | null;
  estado: RadarFonteEstado;
  teto_seguidores: number;
  observacao: string | null;
  criado_por: string | null;
  criado_em: string;
  atualizado_por: string | null;
  atualizado_em: string;
}

export interface RadarHistorico {
  id: number;
  fonte_id: string;
  acao: 'incluiu' | 'editou' | 'pausou' | 'retomou' | 'retirou' | 'reativou';
  feito_por: string | null;
  feito_em: string;
}

export const RADAR_TIPOS: ReadonlyArray<{ valor: RadarFonteTipo; rotulo: string }> = [
  { valor: 'concorrente_nacional', rotulo: 'Concorrente nacional' },
  { valor: 'concorrente_externo', rotulo: 'Concorrente de fora' },
  { valor: 'fornecedor', rotulo: 'Fornecedor' },
  { valor: 'feira', rotulo: 'Feira' },
  { valor: 'associacao', rotulo: 'Associação' },
];

/** `soNacional`: coleta que só vale para concorrente nacional. */
export const RADAR_COLETAS: ReadonlyArray<{
  chave: RadarColeta;
  rotulo: string;
  pede: RadarEndereco;
  soNacional: boolean;
}> = [
  { chave: 'coleta_postagens', rotulo: 'Postagens', pede: 'instagram', soNacional: false },
  { chave: 'coleta_marcados', rotulo: 'Marcados', pede: 'instagram', soNacional: true },
  { chave: 'coleta_seguidos', rotulo: 'Seguidos', pede: 'instagram', soNacional: true },
  { chave: 'coleta_seguidores', rotulo: 'Seguidores', pede: 'instagram', soNacional: true },
  { chave: 'coleta_comentarios', rotulo: 'Comentários', pede: 'instagram', soNacional: true },
  { chave: 'coleta_linkedin', rotulo: 'LinkedIn', pede: 'linkedin', soNacional: false },
  { chave: 'coleta_site', rotulo: 'Site', pede: 'site', soNacional: false },
];

export const TETO_SEGUIDORES_MIN = 100;
export const TETO_SEGUIDORES_MAX = 5000;

export function rotuloDoTipo(tipo: RadarFonteTipo): string {
  return RADAR_TIPOS.find((t) => t.valor === tipo)?.rotulo ?? tipo;
}

/** Aceita `@perfil`, `perfil` ou o endereço inteiro do perfil. */
export function limparInstagram(valor: string | null | undefined): string | null {
  const limpo = (valor ?? '')
    .trim()
    .toLowerCase()
    .replace(/^(https?:\/\/)?(www\.)?instagram\.com\//, '')
    .replace(/[/?#].*$/, '')
    .replace(/^@/, '');
  return limpo === '' ? null : limpo;
}

/** Aceita o nome da página ou o endereço inteiro da página da empresa. */
export function limparLinkedin(valor: string | null | undefined): string | null {
  const limpo = (valor ?? '')
    .trim()
    .toLowerCase()
    .replace(/^(https?:\/\/)?([a-z]{2,3}\.)?linkedin\.com\/(company|school|showcase)\//, '')
    .replace(/[/?#].*$/, '');
  return limpo === '' ? null : limpo;
}

/** Põe `https://` quando falta, tira a barra do fim e deixa o domínio em minúsculas. */
export function limparSite(valor: string | null | undefined): string | null {
  let limpo = (valor ?? '').trim();
  if (limpo === '') return null;
  if (!/^https?:\/\//i.test(limpo)) limpo = `https://${limpo}`;
  limpo = limpo.replace(/\/+$/, '');
  const partes = /^([a-zA-Z]+:\/\/[^/]+)(.*)$/.exec(limpo);
  return partes ? `${partes[1].toLowerCase()}${partes[2]}` : limpo;
}

type Enderecos = Pick<RadarFonte, RadarEndereco>;

/** A coleta só pode ligar se a fonte tem o endereço que ela usa e o tipo permite. */
export function coletaPermitida(
  coleta: RadarColeta,
  fonte: Enderecos & Pick<RadarFonte, 'tipo'>,
): boolean {
  const regra = RADAR_COLETAS.find((c) => c.chave === coleta);
  if (!regra) return false;
  if (!fonte[regra.pede]) return false;
  return !regra.soNacional || fonte.tipo === 'concorrente_nacional';
}

/**
 * O que entra ligado ao incluir: concorrente nacional entra com postagens, marcados e
 * seguidos; seguidores e comentários entram desligados. Os outros tipos só têm postagens.
 */
export function coletasPadrao(
  tipo: RadarFonteTipo,
  enderecos: Enderecos,
): Record<RadarColeta, boolean> {
  const nacional = tipo === 'concorrente_nacional';
  const temInstagram = Boolean(enderecos.instagram);
  return {
    coleta_postagens: temInstagram,
    coleta_marcados: nacional && temInstagram,
    coleta_seguidos: nacional && temInstagram,
    coleta_seguidores: false,
    coleta_comentarios: false,
    coleta_linkedin: Boolean(enderecos.linkedin),
    coleta_site: Boolean(enderecos.site),
  };
}

export interface LinhaColada {
  linha: number;
  nome: string;
  instagram: string | null;
  linkedin: string | null;
  site: string | null;
  erro?: string;
}

const PARECE_DOMINIO = /^[\w-]+(\.[\w-]+)+(\/\S*)?$/;

/**
 * Lê uma lista colada, uma fonte por linha. Em cada linha os campos vêm separados por
 * tabulação, ponto e vírgula ou barra vertical, em qualquer ordem: o nome, o perfil do
 * Instagram (`@perfil` ou o endereço), a página do LinkedIn e o site.
 */
export function lerListaColada(texto: string): LinhaColada[] {
  const saida: LinhaColada[] = [];
  texto.split(/\r?\n/).forEach((bruta, indice) => {
    if (bruta.trim() === '') return;
    const campos = bruta
      .split(/[\t;|]/)
      .map((c) => c.trim())
      .filter((c) => c !== '');
    const item: LinhaColada = {
      linha: indice + 1,
      nome: '',
      instagram: null,
      linkedin: null,
      site: null,
    };
    for (const campo of campos) {
      if (/^(https?:\/\/)?(www\.)?instagram\.com\//i.test(campo) || campo.startsWith('@')) {
        item.instagram = item.instagram ?? limparInstagram(campo);
      } else if (/^(https?:\/\/)?([a-z]{2,3}\.)?linkedin\.com\//i.test(campo)) {
        item.linkedin = item.linkedin ?? limparLinkedin(campo);
      } else if (/^https?:\/\//i.test(campo) || PARECE_DOMINIO.test(campo)) {
        item.site = item.site ?? limparSite(campo);
      } else if (item.nome === '') {
        item.nome = campo;
      }
    }
    if (item.nome === '') {
      item.nome =
        item.instagram ?? item.linkedin ?? item.site?.replace(/^https?:\/\/(www\.)?/, '') ?? '';
    }
    if (!item.instagram && !item.linkedin && !item.site) {
      item.erro = 'Sem perfil, página nem site.';
    } else if (item.nome.length < 2) {
      item.erro = 'Nome com menos de 2 letras.';
    }
    saida.push(item);
  });
  return saida;
}

const MENSAGENS: Record<string, string> = {
  radar_sem_permissao: 'Só o administrador da plataforma mexe nesta lista.',
  radar_dados_invalidos: 'Os dados enviados não puderam ser lidos.',
  radar_fonte_inexistente: 'Esta fonte não existe mais. Recarregue a lista.',
  radar_nome_invalido: 'O nome precisa ter de 2 a 120 letras.',
  radar_tipo_invalido: 'Escolha o tipo da fonte.',
  radar_instagram_invalido: 'O perfil do Instagram não é válido.',
  radar_linkedin_invalido: 'A página do LinkedIn não é válida.',
  radar_site_invalido: 'O endereço do site não é válido.',
  radar_sem_endereco: 'Informe pelo menos o Instagram, o LinkedIn ou o site.',
  radar_teto_seguidores_invalido: `O teto de seguidores vai de ${TETO_SEGUIDORES_MIN} a ${TETO_SEGUIDORES_MAX}.`,
  radar_coleta_sem_instagram: 'Esta coleta precisa do perfil do Instagram.',
  radar_coleta_sem_linkedin: 'Esta coleta precisa da página do LinkedIn.',
  radar_coleta_sem_site: 'Esta coleta precisa do site.',
  radar_coleta_so_concorrente_nacional:
    'Marcados, seguidos, seguidores e comentários só valem para concorrente nacional.',
  radar_endereco_repetido:
    'Este perfil, página ou site já está na lista (confira também os retirados).',
  radar_estado_invalido: 'Estado desconhecido.',
  radar_transicao_invalida: 'Fonte retirada só pode ser reativada.',
};

/** Traduz o código devolvido pelo banco para a frase que a tela mostra. */
export function mensagemDoRadar(codigo: string | null | undefined): string {
  const chave = (codigo ?? '').trim();
  return MENSAGENS[chave] ?? (chave === '' ? 'Falha ao falar com o banco.' : chave);
}
