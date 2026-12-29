import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';
import { ConsensusPoint } from '@/stores/oracleStore';
import { CheckCircle2, Circle, MinusCircle, XCircle, type LucideIcon } from 'lucide-react';

interface ConsensusMatrixProps {
  points: ConsensusPoint[];
  overallConsensus: number;
}

const levelConfig = {
  strong: {
    color: 'bg-nexus-emerald/20 text-nexus-emerald border-nexus-emerald/30',
    icon: 'Circle',
    label: 'Forte',
  },
  partial: {
    color: 'bg-nexus-amber/20 text-nexus-amber border-nexus-amber/30',
    icon: 'Circle',
    label: 'Parcial',
  },
  disputed: {
    color: 'bg-nexus-rose/20 text-nexus-rose border-nexus-rose/30',
    icon: 'Circle',
    label: 'Disputado',
  },
  unique: { color: 'bg-primary/20 text-primary border-primary/30', icon: 'Circle', label: 'Único' },
};

const positionIcon: Record<string, LucideIcon> = {
  agree: CheckCircle2,
  disagree: XCircle,
  partially_agree: MinusCircle,
  not_mentioned: Circle,
};

export function ConsensusMatrix({ points, overallConsensus }: ConsensusMatrixProps) {
  if (!points.length) return null;

  const models = [...new Set(points.flatMap((p) => p.modelPositions.map((mp) => mp.model)))];
  const shortName = (m: string) => m.split('/').pop() || m;

  const grouped = {
    strong: points.filter((p) => p.consensusLevel === 'strong'),
    partial: points.filter((p) => p.consensusLevel === 'partial'),
    disputed: points.filter((p) => p.consensusLevel === 'disputed'),
    unique: points.filter((p) => p.consensusLevel === 'unique'),
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="text-body-sm font-semibold text-foreground flex items-center gap-2">
          Mapa de Consenso
        </h3>
        <div className="flex items-center gap-2">
          <span className="text-meta text-muted-foreground">Consenso geral:</span>
          <Badge
            variant="outline"
            className={`text-meta ${overallConsensus >= 80 ? 'border-nexus-emerald/50 text-nexus-emerald' : overallConsensus >= 50 ? 'border-nexus-amber/50 text-nexus-amber' : 'border-nexus-rose/50 text-nexus-rose'}`}
          >
            {overallConsensus}%
          </Badge>
        </div>
      </div>

      {/* Summary badges */}
      <div className="flex gap-2 flex-wrap">
        {Object.entries(grouped).map(
          ([level, pts]) =>
            pts.length > 0 && (
              <Badge
                key={level}
                variant="outline"
                className={`text-meta ${levelConfig[level as keyof typeof levelConfig].color}`}
              >
                {levelConfig[level as keyof typeof levelConfig].icon} {pts.length}{' '}
                {levelConfig[level as keyof typeof levelConfig].label}
              </Badge>
            ),
        )}
      </div>

      {/* Table */}
      <div className="rounded-lg border border-border/50 overflow-hidden">
        <div className="overflow-x-auto">
          <Table className="w-full text-meta">
            <TableHeader>
              <TableRow className="bg-secondary/50 border-b border-border/50">
                <TableHead className="text-left p-2.5 text-muted-foreground font-medium">
                  Ponto
                </TableHead>
                {models.map((m) => (
                  <TableHead
                    key={m}
                    className="text-center p-2.5 text-muted-foreground font-medium min-w-[80px]"
                  >
                    {shortName(m)}
                  </TableHead>
                ))}
                <TableHead className="text-center p-2.5 text-muted-foreground font-medium w-16">
                  Status
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {points.map((point, i) => (
                <TableRow
                  key={point.id}
                  className={`border-b border-border/30 ${i % 2 === 0 ? 'bg-background' : 'bg-secondary/20'}`}
                >
                  <TableCell className="p-2.5 text-foreground max-w-[200px]">
                    <span className="line-clamp-2">{point.claim}</span>
                    <Badge variant="outline" className="text-meta mt-1 opacity-60">
                      {point.category}
                    </Badge>
                  </TableCell>
                  {models.map((m) => {
                    const pos = point.modelPositions.find((mp) => mp.model === m);
                    return (
                      <TableCell key={m} className="text-center p-2.5" title={pos?.detail}>
                        <span className="text-title-sm">
                          {(() => {
                            const Ic = positionIcon[pos?.position || 'not_mentioned'];
                            return <Ic className="mx-auto h-4 w-4" aria-hidden="true" />;
                          })()}
                        </span>
                      </TableCell>
                    );
                  })}
                  <TableCell className="text-center p-2.5">
                    <span className="text-title-sm">{levelConfig[point.consensusLevel].icon}</span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
