/**
 * 03-N17 — o chunk/overlap escolhido na tela precisa chegar na `rag-ingest`.
 * Antes: `IngestionConfigPanel` guardava em useState e os envios fixavam 1000/200.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  defaultIngestionConfig,
  loadIngestionConfig,
  normalizarIngestionConfig,
  saveIngestionConfig,
} from '@/lib/ingestionConfig';

describe('configuracao de ingestao', () => {
  beforeEach(() => window.localStorage.clear());

  it('sem nada salvo cai no padrao da edge (1000/200)', () => {
    expect(loadIngestionConfig()).toEqual(defaultIngestionConfig());
  });

  it('o que a tela salva e o que a ingestao le', () => {
    saveIngestionConfig({ chunkSize: 1800, chunkOverlap: 300 });
    expect(loadIngestionConfig()).toEqual({ chunkSize: 1800, chunkOverlap: 300 });
  });

  it('valores fora dos limites da edge sao descartados, nao enviados', () => {
    // 9000 estoura o teto (2000) e ainda fica acima do chunk minimo (100) -> vira 20%.
    expect(normalizarIngestionConfig({ chunkSize: 50, chunkOverlap: 9000 })).toEqual({
      chunkSize: 100,
      chunkOverlap: 20,
    });
    expect(normalizarIngestionConfig({ chunkSize: 99999, chunkOverlap: -5 })).toEqual({
      chunkSize: 8000,
      chunkOverlap: 0,
    });
  });

  it('sobreposicao maior que o chunk vira 20% (mesma regra da edge)', () => {
    expect(normalizarIngestionConfig({ chunkSize: 500, chunkOverlap: 800 })).toEqual({
      chunkSize: 500,
      chunkOverlap: 100,
    });
  });

  it('valor corrompido no armazenamento nao quebra a ingestao', () => {
    window.localStorage.setItem('nexus.ingestion_config.v1', '{nao e json');
    expect(loadIngestionConfig()).toEqual(defaultIngestionConfig());
  });
});
