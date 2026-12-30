/**
 * Regras da lista de fontes do radar de concorrentes que valem no navegador.
 * As mesmas regras são garantidas no banco pela migration
 * 20261230124000_radar_fontes_monitoradas.
 */
import { describe, expect, it } from 'vitest';
import {
  coletaPermitida,
  coletasPadrao,
  lerListaColada,
  limparInstagram,
  limparLinkedin,
  limparSite,
  mensagemDoRadar,
} from '@/lib/radarFontes';

describe('radar de concorrentes — limpeza de endereço', () => {
  it('aceita arroba, nome solto e endereço inteiro do Instagram', () => {
    expect(limparInstagram('@Concorrente.A')).toBe('concorrente.a');
    expect(limparInstagram('  concorrente.a ')).toBe('concorrente.a');
    expect(limparInstagram('https://www.instagram.com/Concorrente.A/?hl=pt')).toBe('concorrente.a');
    expect(limparInstagram('instagram.com/Concorrente.A')).toBe('concorrente.a');
    expect(limparInstagram('  ')).toBeNull();
  });

  it('tira o endereço da página do LinkedIn e fica com o nome', () => {
    expect(limparLinkedin('https://br.linkedin.com/company/Concorrente-A/posts/')).toBe(
      'concorrente-a',
    );
    expect(limparLinkedin('concorrente-a')).toBe('concorrente-a');
    expect(limparLinkedin('linkedin.com/company/concorrente-a')).toBe('concorrente-a');
    expect(limparLinkedin('')).toBeNull();
  });

  it('completa o protocolo do site, tira a barra do fim e preserva o caminho', () => {
    expect(limparSite('exemplo.com.br/')).toBe('https://exemplo.com.br');
    expect(limparSite('HTTPS://EXEMPLO.COM.BR/Catalogo')).toBe('https://exemplo.com.br/Catalogo');
    expect(limparSite(null)).toBeNull();
  });
});

describe('radar de concorrentes — o que entra ligado e o que pode ligar', () => {
  const tudo = { instagram: 'a', linkedin: 'a', site: 'https://a.example' };

  it('concorrente nacional entra com postagens, marcados e seguidos; seguidores e comentários desligados', () => {
    expect(coletasPadrao('concorrente_nacional', tudo)).toEqual({
      coleta_postagens: true,
      coleta_marcados: true,
      coleta_seguidos: true,
      coleta_seguidores: false,
      coleta_comentarios: false,
      coleta_linkedin: true,
      coleta_site: true,
    });
  });

  it('fornecedor, feira e concorrente de fora não entram com coleta de cliente', () => {
    for (const tipo of ['fornecedor', 'feira', 'associacao', 'concorrente_externo'] as const) {
      const padrao = coletasPadrao(tipo, tudo);
      expect(padrao.coleta_postagens).toBe(true);
      expect(padrao.coleta_marcados).toBe(false);
      expect(padrao.coleta_seguidos).toBe(false);
      expect(coletaPermitida('coleta_seguidores', { tipo, ...tudo })).toBe(false);
    }
  });

  it('sem o endereço a coleta não entra ligada nem pode ligar', () => {
    const semInstagram = { instagram: null, linkedin: null, site: 'https://a.example' };
    expect(coletasPadrao('concorrente_nacional', semInstagram).coleta_postagens).toBe(false);
    expect(
      coletaPermitida('coleta_postagens', { tipo: 'concorrente_nacional', ...semInstagram }),
    ).toBe(false);
    expect(coletaPermitida('coleta_site', { tipo: 'concorrente_nacional', ...semInstagram })).toBe(
      true,
    );
    expect(coletaPermitida('coleta_seguidores', { tipo: 'concorrente_nacional', ...tudo })).toBe(
      true,
    );
  });
});

describe('radar de concorrentes — lista colada', () => {
  it('não toma por perfil um site que só cita a rede no meio do endereço', () => {
    const [lida] = lerListaColada('Loja D; https://lojad.example/instagram.com/lojad');
    expect(lida.instagram).toBeNull();
    expect(lida.site).toBe('https://lojad.example/instagram.com/lojad');
  });

  it('lê os campos em qualquer ordem e com qualquer separador aceito', () => {
    const lidas = lerListaColada(
      [
        'Concorrente A; @concorrente.a; https://www.linkedin.com/company/concorrente-a; concorrentea.com.br',
        '',
        'https://instagram.com/concorrenteb\tConcorrente B',
        'Feira C | https://feirac.example/2027',
      ].join('\n'),
    );
    expect(lidas).toHaveLength(3);
    expect(lidas[0]).toMatchObject({
      linha: 1,
      nome: 'Concorrente A',
      instagram: 'concorrente.a',
      linkedin: 'concorrente-a',
      site: 'https://concorrentea.com.br',
    });
    expect(lidas[1]).toMatchObject({ linha: 3, nome: 'Concorrente B', instagram: 'concorrenteb' });
    expect(lidas[2]).toMatchObject({
      linha: 4,
      nome: 'Feira C',
      site: 'https://feirac.example/2027',
    });
    expect(lidas.every((l) => l.erro === undefined)).toBe(true);
  });

  it('usa o perfil como nome quando o nome não veio', () => {
    const [lida] = lerListaColada('@sonomeperfil');
    expect(lida.nome).toBe('sonomeperfil');
    expect(lida.erro).toBeUndefined();
  });

  it('marca a linha que não tem perfil, página nem site', () => {
    expect(lerListaColada('Só o nome')[0].erro).toBe('Sem perfil, página nem site.');
  });
});

describe('radar de concorrentes — mensagens', () => {
  it('traduz o código do banco e devolve o texto quando o código é desconhecido', () => {
    expect(mensagemDoRadar('radar_endereco_repetido')).toContain('já está na lista');
    expect(mensagemDoRadar('erro novo')).toBe('erro novo');
    expect(mensagemDoRadar('')).toBe('Falha ao falar com o banco.');
  });
});
