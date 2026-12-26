import { useRef, useEffect } from 'react';
import { TABS } from '@/data/agentBuilderData';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAgentBuilderStore } from '@/stores/agentBuilderStore';
import { cn } from '@/lib/utils';

export function TabNavigation() {
  const { activeTab, setActiveTab } = useAgentBuilderStore();
  const containerRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }, [activeTab]);

  return (
    <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as typeof activeTab)}>
      <TabsList
        ref={containerRef}
        className="flex h-auto w-full justify-start gap-0.5 overflow-x-auto rounded-none border-b bg-transparent px-3 scrollbar-hide [mask-image:linear-gradient(to_right,black_calc(100%-24px),transparent)]"
        style={{ borderColor: 'hsl(var(--nexus-border))' }}
        aria-label="Módulos do agente"
      >
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <TabsTrigger
              key={tab.id}
              value={tab.id}
              ref={isActive ? activeRef : undefined}
              className={cn(
                'flex shrink-0 items-center gap-1.5 rounded-none border-b-2 px-3 py-2.5 text-meta font-medium whitespace-nowrap transition-all duration-200',
                'data-[state=active]:border-primary data-[state=active]:bg-primary/5 data-[state=active]:font-bold data-[state=active]:text-primary data-[state=active]:shadow-none',
                'text-muted-foreground border-transparent hover:bg-muted/30 hover:text-foreground',
              )}
            >
              <span className="text-body-sm">{tab.icon}</span>
              <span className="hidden sm:inline">{tab.label}</span>
            </TabsTrigger>
          );
        })}
      </TabsList>
    </Tabs>
  );
}
