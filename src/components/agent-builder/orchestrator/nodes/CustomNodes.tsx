import { Handle, Position } from 'reactflow';
import { Bot, Play, Shuffle, Sparkles, Target, Wrench, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface NodeProps {
  data: { label?: string; [key: string]: unknown };
  selected?: boolean;
}

const nodeBase =
  'rounded-lg border bg-card px-4 py-2 shadow-nexus-sm min-w-[140px] text-center text-meta font-medium transition-all';

function makeNode(icon: LucideIcon, label: string, color: string, hasIn: boolean, hasOut: boolean) {
  return function Node({ data, selected }: NodeProps) {
    const Icon = icon;
    return (
      <div className={cn(nodeBase, color, selected && 'ring-2 ring-primary')}>
        {hasIn && <Handle type="target" position={Position.Left} />}
        <div className="flex items-center justify-center gap-1.5">
          <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>{data.label || label}</span>
        </div>
        {hasOut && <Handle type="source" position={Position.Right} />}
      </div>
    );
  };
}

export const TriggerNode = makeNode(
  Play,
  'Trigger',
  'border-nexus-green/50 bg-nexus-green/10',
  false,
  true,
);
export const AgentNode = makeNode(
  Bot,
  'Agent',
  'border-nexus-blue/50 bg-nexus-blue/10',
  true,
  true,
);
export const ToolNode = makeNode(
  Wrench,
  'Tool',
  'border-nexus-purple/50 bg-nexus-purple/10',
  true,
  true,
);
export const ConditionNode = makeNode(
  Shuffle,
  'Condition',
  'border-nexus-yellow/50 bg-nexus-yellow/10',
  true,
  true,
);
export const TransformNode = makeNode(
  Sparkles,
  'Transform',
  'border-nexus-rose/50 bg-nexus-rose/10',
  true,
  true,
);
export const OutputNode = makeNode(
  Target,
  'Output',
  'border-nexus-red/50 bg-nexus-red/10',
  true,
  false,
);

export const nodeTypes = {
  trigger: TriggerNode,
  agent: AgentNode,
  tool: ToolNode,
  condition: ConditionNode,
  transform: TransformNode,
  output: OutputNode,
};

export const NODE_PALETTE = [
  { type: 'trigger', icon: 'Play', label: 'Trigger', desc: 'Entrada do fluxo' },
  { type: 'agent', icon: 'Bot', label: 'Agente', desc: 'Chamada a um agente' },
  { type: 'tool', icon: 'Wrench', label: 'Ferramenta', desc: 'Execução de tool' },
  { type: 'condition', icon: 'Shuffle', label: 'Condição', desc: 'Branch if/else' },
  { type: 'transform', icon: 'Sparkles', label: 'Transform', desc: 'Transforma dados' },
  { type: 'output', icon: 'Target', label: 'Output', desc: 'Saída final' },
];
