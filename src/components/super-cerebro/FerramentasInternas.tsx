/**
 * Catalogo das telas internas do Super-Cerebro.
 *
 * Medicao de 15/12: tres telas existiam como rota e nao tinham nenhum link na
 * interface — so abriam para quem decorasse a URL:
 *
 *   /super-cerebro/e2ee-simulacao  E2EESimulationPage
 *   /docs/typography               TypographyDocsPage (documento de design, nao rota publica)
 *   /docs/partitioning             PartitioningDocsPage (documento de operacao, idem)
 *
 * As duas ultimas ficam fora do menu de navegacao de proposito — sao documento, nao
 * tela de produto. Este catalogo da a entrada sem poluir a navegacao.
 */
import { Link } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowUpRight, ShieldCheck, Type, Database } from 'lucide-react';

interface FerramentaInterna {
  rota: string;
  titulo: string;
  descricao: string;
  Icone: typeof ShieldCheck;
}

const FERRAMENTAS_INTERNAS: FerramentaInterna[] = [
  {
    rota: '/super-cerebro/e2ee-simulacao',
    titulo: 'Criptografia ponta a ponta (simulação)',
    descricao:
      'Tela cheia do fluxo de sincronização criptografada. O mesmo conteúdo vive na aba E2EE do Cérebro.',
    Icone: ShieldCheck,
  },
  {
    rota: '/docs/typography',
    titulo: 'Tipografia do produto',
    descricao: 'Escala, pesos e usos de cada estilo de texto — referência de design.',
    Icone: Type,
  },
  {
    rota: '/docs/partitioning',
    titulo: 'Particionamento do banco',
    descricao: 'Como as tabelas grandes são divididas e mantidas — referência de operação.',
    Icone: Database,
  },
];

export function FerramentasInternas() {
  return (
    <Card data-testid="ferramentas-internas">
      <CardHeader>
        <CardTitle className="text-body">Ferramentas internas</CardTitle>
        <CardDescription>
          Telas que não aparecem no menu principal. Ficam aqui para não ficarem só por URL.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {FERRAMENTAS_INTERNAS.map(({ rota, titulo, descricao, Icone }) => (
          <Link
            key={rota}
            to={rota}
            className="group rounded-lg border p-3 transition-colors hover:border-primary/40 hover:bg-muted/40"
          >
            <div className="flex items-start gap-2">
              <Icone className="h-4 w-4" className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div className="min-w-0">
                <p className="flex items-center gap-1 text-body-sm font-medium">
                  {titulo}
                  <ArrowUpRight className="h-4 w-4" className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100" />
                </p>
                <p className="text-meta text-muted-foreground">{descricao}</p>
              </div>
            </div>
          </Link>
        ))}
      </CardContent>
    </Card>
  );
}
