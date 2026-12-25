import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Plus,
  Wand2,
  AlertTriangle,
  Crosshair,
  Lock,
  Sparkles,
  FileSearch,
  ChevronDown,
  FileText,
  Unlock,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import {
  REQUIRED_PROMPT_SECTIONS,
  analyzeSectionContent,
  type PromptSectionKey,
} from '@/lib/validations/quickAgentSchema';
import { extractSectionFromPrompt } from '@/lib/promptSectionLocator';
import { cn } from '@/lib/utils';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { SECTION_TEMPLATES, getDefaultTemplate, type SectionTemplate } from './sectionTemplates';

interface Props {
  prompt: string;
  /**
   * Insert a snippet at the canonical position for `key` (or append if no key).
   * The parent is responsible for actually splicing into the prompt string.
   */
  onInsert: (snippet: string, key?: PromptSectionKey) => void;
  /**
   * Optional batch insert: receives every pending (snippet, key) pair in
   * canonical order in a single call. Lets the parent splice them onto a
   * shared working buffer (avoiding stale-state bugs from looping `onInsert`)
   * and place the caret inside the last inserted block.
   */
  onInsertBatch?: (items: Array<{ snippet: string; key: PromptSectionKey }>) => void;
  /**
   * Called when the user wants to jump the editor to a specific section.
   * If the section is missing, `snippetIfMissing` is provided so the parent
   * can insert the skeleton before scrolling.
   */
  onJumpToSection?: (key: PromptSectionKey, snippetIfMissing?: string) => void;
  /**
   * Full text of the currently active variant template (Equilibrado / Conciso /
   * Detalhado). When provided, the checklist uses this as the source of snippets
   * for missing sections — so "Inserir + ir" preenche com o conteúdo da variação,
   * não com o esqueleto genérico.
   */
  activeVariantPrompt?: string | null;
  /** Display label of the active variant (e.g. "Conciso"). */
  activeVariantLabel?: string | null;
  /** Whether the prompt is in custom-locked mode (no variant active). */
  customLocked?: boolean;
  /**
   * User rule: when ON, edits driven by this checklist will auto-release the
   * Custom lock instead of forcing a re-lock. The wizard owns persistence.
   */
  autoUnlockEnabled?: boolean;
  onToggleAutoUnlock?: (next: boolean) => void;
}

/**
 * Legacy export kept for backwards compatibility — now points to the *first*
 * template per section (which is guaranteed to clear the depth check).
 * New code should use `SECTION_TEMPLATES` from './sectionTemplates' instead.
 */

export const SECTION_SNIPPETS: Record<PromptSectionKey, string> = {
  persona: getDefaultTemplate('persona').body,
  scope: getDefaultTemplate('scope').body,
  format: getDefaultTemplate('format').body,
  rules: getDefaultTemplate('rules').body,
};

/** Count words in a snippet (used for the "preencheria com ~N palavras" hint). */
function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function PromptSectionChecklist({
  prompt,
  onInsert,
  onInsertBatch,
  onJumpToSection,
  activeVariantPrompt,
  activeVariantLabel,
  customLocked,
  autoUnlockEnabled,
  onToggleAutoUnlock,
}: Props) {
  const reports = useMemo(() => analyzeSectionContent(prompt), [prompt]);
  const total = REQUIRED_PROMPT_SECTIONS.length;
  const ok = reports.filter((r) => r.present && !r.thinReason).length;
  const allOk = ok === total;
  const missingCount = reports.filter((r) => !r.present).length;
  const thinCount = reports.filter((r) => r.present && r.thinReason).length;
  const incompleteKeys = reports.filter((r) => !r.present || r.thinReason).map((r) => r.key);

  // Per-section effective snippet: prefer the active variant's content, fall
  // back to the generic skeleton. Recomputed in real time.
  const effectiveSnippets = useMemo(() => {
    const out = {} as Record<
      PromptSectionKey,
      { snippet: string; fromVariant: boolean; words: number }
    >;
    for (const sec of REQUIRED_PROMPT_SECTIONS) {
      const fromVariant = activeVariantPrompt
        ? extractSectionFromPrompt(activeVariantPrompt, sec.key)
        : null;
      const snippet = fromVariant ?? SECTION_SNIPPETS[sec.key];
      out[sec.key] = {
        snippet,
        fromVariant: !!fromVariant,
        words: wordCount(snippet),
      };
    }
    return out;
  }, [activeVariantPrompt]);

  const hasVariant = !!activeVariantPrompt && !customLocked;

  // Per-section extracted body from the *current* prompt — feeds the drawer.
  const sectionBodies = useMemo(() => {
    const out = {} as Record<PromptSectionKey, { body: string | null; words: number }>;
    for (const sec of REQUIRED_PROMPT_SECTIONS) {
      const body = extractSectionFromPrompt(prompt, sec.key);
      out[sec.key] = { body, words: body ? wordCount(body) : 0 };
    }
    return out;
  }, [prompt]);
  const totalWords = Object.values(sectionBodies).reduce((acc, s) => acc + s.words, 0);

  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'nexus-card space-y-2.5 transition-colors',
        allOk
          ? 'border-nexus-emerald/30 bg-nexus-emerald/5'
          : 'border-nexus-amber/40 bg-nexus-amber/5',
      )}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <p className="text-body-sm font-heading font-semibold text-foreground">
            Checklist do prompt
          </p>
          <p className="text-meta text-muted-foreground">
            {hasVariant
              ? `Cobertura mínima — fonte: variação "${activeVariantLabel}"`
              : customLocked
                ? 'Cobertura mínima — modo customizado (snippets genéricos)'
                : 'Seções mínimas + conteúdo suficiente em cada uma'}
          </p>
          {/* Auto-unlock rule — small, opt-in, persisted in localStorage by the wizard. */}
          {onToggleAutoUnlock && (
            <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-md border border-border/50 bg-secondary/40 px-2 py-1">
              <Switch className="h-4 w-4"
                id="checklist-auto-unlock"
                checked={!!autoUnlockEnabled}
                onCheckedChange={onToggleAutoUnlock}
                aria-label="Destravar modo customizado ao usar o checklist"
              />
              <Label
                htmlFor="checklist-auto-unlock"
                className="text-meta text-muted-foreground cursor-pointer inline-flex items-center gap-1 leading-none"
                title="Quando ligado, inserir Persona/Escopo/Formato/Regras pelo checklist sai do modo customizado e reativa a detecção automática de variações."
              >
                <Unlock className="h-4 w-4" className="h-2.5 w-2.5" />
                Destravar Custom ao usar o checklist
              </Label>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {/* Variant badge — clarifies the "4/4" reference. */}
          {hasVariant && activeVariantLabel && (
            <span
              className="text-meta uppercase tracking-wider font-mono px-2 py-0.5 rounded-full border inline-flex items-center gap-1 border-primary/40 bg-primary/10 text-primary"
              title={`O preenchimento das seções pendentes virá da variação "${activeVariantLabel}".`}
            >
              <Sparkles className="h-4 w-4" className="h-2.5 w-2.5" />
              {activeVariantLabel}
            </span>
          )}
          {customLocked && (
            <span
              className="text-meta uppercase tracking-wider font-mono px-2 py-0.5 rounded-full border inline-flex items-center gap-1 border-nexus-amber/40 bg-nexus-amber/10 text-nexus-amber"
              title="Edição manual detectada — usando snippets genéricos."
            >
              <Lock className="h-4 w-4" className="h-2.5 w-2.5" />
              customizado
            </span>
          )}
          {/* Drawer trigger — opens the side panel with extracted bodies. */}
          <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
            <SheetTrigger asChild>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1.5 text-meta"
                aria-label="Inspecionar conteúdo extraído de cada seção"
                title="Ver corpo extraído + contagem de palavras de cada seção"
              >
                <FileSearch className="h-4 w-4" className="h-3 w-3" />
                Inspecionar
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-full sm:max-w-lg overflow-y-auto">
              <SheetHeader className="space-y-1.5">
                <SheetTitle className="flex items-center gap-2">
                  <FileSearch className="h-4 w-4" className="h-4 w-4 text-primary" />
                  Inspeção das seções
                </SheetTitle>
                <SheetDescription>
                  Conteúdo extraído do prompt atual, agrupado por seção.{' '}
                  <span className="font-mono tabular-nums">{totalWords}</span> palavra
                  {totalWords === 1 ? '' : 's'} no total · {ok}/{total} seções completas.
                </SheetDescription>
              </SheetHeader>
              <div className="mt-6 space-y-4">
                {reports.map((r) => {
                  const body = sectionBodies[r.key];
                  const isOk = r.present && !r.thinReason;
                  const isThin = r.present && !!r.thinReason;
                  const tone = isOk
                    ? 'border-nexus-emerald/30 bg-nexus-emerald/5'
                    : isThin
                      ? 'border-nexus-amber/40 bg-nexus-amber/5'
                      : 'border-border/50 bg-secondary/30';
                  return (
                    <section
                      key={r.key}
                      className={cn('rounded-lg border p-3 space-y-2 transition-colors', tone)}
                    >
                      <header className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 min-w-0">
                          {isOk ? (
                            <CheckCircle2 className="h-4 w-4"
                              className="h-4 w-4 text-nexus-emerald shrink-0"
                              aria-hidden
                            />
                          ) : isThin ? (
                            <AlertTriangle className="h-4 w-4"
                              className="h-4 w-4 text-nexus-amber shrink-0"
                              aria-hidden
                            />
                          ) : (
                            <Circle className="h-4 w-4"
                              className="h-4 w-4 text-muted-foreground shrink-0"
                              aria-hidden
                            />
                          )}
                          <h3 className="text-body-sm font-medium text-foreground truncate">
                            ## {r.label}
                          </h3>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={cn(
                              'text-meta font-mono px-2 py-0.5 rounded-full border',
                              isOk
                                ? 'border-nexus-emerald/40 bg-nexus-emerald/10 text-nexus-emerald'
                                : isThin
                                  ? 'border-nexus-amber/40 bg-nexus-amber/10 text-nexus-amber'
                                  : 'border-border bg-background text-muted-foreground',
                            )}
                            title={
                              isOk
                                ? 'Cobertura suficiente'
                                : isThin
                                  ? (r.thinReason ?? undefined)
                                  : 'Seção ausente'
                            }
                          >
                            {body.words} palavra{body.words === 1 ? '' : 's'}
                          </span>
                          {onJumpToSection && r.present && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                onJumpToSection(r.key);
                                setDrawerOpen(false);
                              }}
                              className="h-6 gap-1 text-meta text-primary hover:bg-primary/10 px-2"
                              aria-label={`Ir para a seção ${r.label} no editor`}
                            >
                              <Crosshair className="h-4 w-4" className="h-3 w-3" /> Ir
                            </Button>
                          )}
                        </div>
                      </header>
                      {body.body ? (
                        <pre className="text-[12px] leading-relaxed whitespace-pre-wrap break-words font-mono text-foreground/85 max-h-64 overflow-y-auto bg-background/60 rounded-md p-2.5 border border-border/40">
                          {body.body.trim()}
                        </pre>
                      ) : (
                        <p className="text-meta italic text-muted-foreground">
                          Seção não encontrada no prompt atual.
                          {hasVariant
                            ? ` "Inserir + ir" preencheria com ~${effectiveSnippets[r.key].words} palavras da variação ${activeVariantLabel}.`
                            : ' Use "Inserir + ir" para adicionar o esqueleto.'}
                        </p>
                      )}
                    </section>
                  );
                })}
              </div>
            </SheetContent>
          </Sheet>
          {!allOk && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                const items = incompleteKeys.map((k) => ({
                  snippet: effectiveSnippets[k].snippet,
                  key: k,
                }));
                if (onInsertBatch) {
                  // Preferred path: parent splices everything onto a shared
                  // working buffer in one shot, then places the cursor inside
                  // the last inserted block.
                  onInsertBatch(items);
                } else {
                  // Legacy fallback — kept for callers that haven't migrated.
                  for (const it of items) onInsert(it.snippet, it.key);
                }
              }}
              className="h-7 gap-1.5 text-meta border-nexus-amber/40 text-nexus-amber hover:bg-nexus-amber/10 hover:text-nexus-amber hover:border-nexus-amber/60"
              aria-label={
                hasVariant
                  ? `Completar com variação ${activeVariantLabel} (${incompleteKeys.length} pendentes)`
                  : `Inserir esqueletos de ${incompleteKeys.length} ${incompleteKeys.length === 1 ? 'seção pendente' : 'seções pendentes'}`
              }
            >
              <Wand2 className="h-4 w-4" className="h-3 w-3" />
              {hasVariant
                ? `Completar com ${activeVariantLabel}`
                : `Inserir ${incompleteKeys.length === 1 ? 'a pendente' : `as ${incompleteKeys.length} pendentes`}`}
            </Button>
          )}
          <span
            className={cn(
              'text-meta font-mono font-semibold px-2 py-0.5 rounded-full border',
              allOk
                ? 'border-nexus-emerald/40 bg-nexus-emerald/15 text-nexus-emerald'
                : 'border-nexus-amber/50 bg-nexus-amber/15 text-nexus-amber',
            )}
            title={`${ok} de ${total} seções obrigatórias com conteúdo suficiente`}
          >
            {ok}/{total} ✓
          </span>
        </div>
      </div>

      <ul className="space-y-1.5">
        {reports.map((r) => {
          const isOk = r.present && !r.thinReason;
          const isThin = r.present && !!r.thinReason;
          const eff = effectiveSnippets[r.key];
          return (
            <li key={r.key} className="flex items-center justify-between gap-2 text-meta">
              <div className="flex items-center gap-2 min-w-0">
                {isOk ? (
                  <CheckCircle2 className="h-4 w-4" className="h-4 w-4 text-nexus-emerald shrink-0" aria-hidden />
                ) : isThin ? (
                  <AlertTriangle className="h-4 w-4" className="h-4 w-4 text-nexus-amber shrink-0" aria-hidden />
                ) : (
                  <Circle className="h-4 w-4" className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden />
                )}
                <span
                  className={cn(
                    'font-medium truncate',
                    isOk
                      ? 'text-foreground'
                      : isThin
                        ? 'text-nexus-amber'
                        : 'text-muted-foreground',
                  )}
                >
                  {r.label}
                </span>
                <span
                  className={cn(
                    'text-meta font-mono truncate hidden sm:inline',
                    isThin ? 'text-nexus-amber/80' : 'text-muted-foreground/70',
                  )}
                >
                  {isOk
                    ? `detectada · ${r.wordCount} palavras`
                    : isThin
                      ? `${r.thinReason}`
                      : hasVariant && eff.fromVariant
                        ? `${activeVariantLabel} preenche com ~${eff.words} palavras`
                        : `adicione "## ${r.label}"`}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {isThin && onJumpToSection && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => onJumpToSection(r.key)}
                    className="h-7 gap-1 text-meta text-nexus-amber hover:bg-nexus-amber/10"
                    aria-label={`Ir para a seção ${r.label} no editor`}
                    title="Pular para esta seção no editor"
                  >
                    <Crosshair className="h-4 w-4" className="h-3 w-3" /> Ir para
                  </Button>
                )}
                {!isOk && (
                  <div className="flex items-center">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        if (!r.present && onJumpToSection) {
                          // Insert + jump in a single action.
                          onJumpToSection(r.key, eff.snippet);
                        } else {
                          // Splice at canonical position via key-aware onInsert.
                          onInsert(eff.snippet, r.key);
                          if (onJumpToSection) onJumpToSection(r.key);
                        }
                      }}
                      className="h-7 gap-1 text-meta text-primary hover:bg-primary/10 rounded-r-none border-r border-border/40 pr-1.5"
                      aria-label={`${isThin ? 'Reinserir' : 'Inserir'} seção ${r.label}${eff.fromVariant ? ` da variação ${activeVariantLabel}` : ''}`}
                    >
                      <Plus className="h-4 w-4" className="h-3 w-3" /> {isThin ? 'Expandir' : 'Inserir + ir'}
                    </Button>
                    <SectionTemplatePicker
                      sectionKey={r.key}
                      sectionLabel={r.label}
                      onPick={(tpl) => {
                        const snippet = `\n\n${tpl.body}\n`;
                        if (!r.present && onJumpToSection) {
                          onJumpToSection(r.key, snippet);
                        } else {
                          onInsert(snippet, r.key);
                          if (onJumpToSection) onJumpToSection(r.key);
                        }
                      }}
                    />
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {!allOk && (
        <div className="text-meta text-nexus-amber pt-1 border-t border-nexus-amber/20 space-y-0.5">
          {missingCount > 0 && (
            <p>
              ⚠{' '}
              {missingCount === 1
                ? 'Falta 1 seção obrigatória.'
                : `Faltam ${missingCount} seções obrigatórias.`}
            </p>
          )}
          {thinCount > 0 && (
            <p>
              ⚠{' '}
              {thinCount === 1
                ? '1 seção com conteúdo insuficiente'
                : `${thinCount} seções com conteúdo insuficiente`}{' '}
              (mín. 8 palavras cada).
            </p>
          )}
          <p className="text-muted-foreground">Resolva antes de criar o agente.</p>
        </div>
      )}
    </div>
  );
}

/**
 * Per-section dropdown that lists every prebuilt template for that section.
 * Picking a template inserts its body at the canonical position via the
 * parent's `onPick` callback. Each template is pre-validated to clear the
 * minimum-depth check (12+ prose words per section).
 */
function SectionTemplatePicker({
  sectionKey,
  sectionLabel,
  onPick,
}: {
  sectionKey: PromptSectionKey;
  sectionLabel: string;
  onPick: (tpl: SectionTemplate) => void;
}) {
  const [open, setOpen] = useState(false);
  const templates = SECTION_TEMPLATES[sectionKey];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-7 px-1.5 text-primary hover:bg-primary/10 rounded-l-none"
          aria-label={`Escolher template para ${sectionLabel}`}
          title="Escolher um template pronto"
        >
          <ChevronDown className="h-4 w-4" className="h-3 w-3" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-2">
        <div className="px-2 py-1.5 mb-1 border-b border-border/40">
          <p className="text-meta font-heading font-semibold text-foreground flex items-center gap-1.5">
            <FileText className="h-4 w-4" className="h-3 w-3 text-primary" />
            Templates para {sectionLabel}
          </p>
          <p className="text-meta text-muted-foreground mt-0.5">
            Cada template já passa na validação de profundidade.
          </p>
        </div>
        <ul className="space-y-0.5">
          {templates.map((tpl) => {
            const words = wordCount(tpl.body);
            return (
              <li key={tpl.id}>
                <button
                  type="button"
                  onClick={() => {
                    onPick(tpl);
                    setOpen(false);
                  }}
                  className="w-full text-left rounded-md px-2 py-1.5 hover:bg-primary/10 focus-visible:bg-primary/10 focus-visible:outline-none transition-colors group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-meta font-medium text-foreground group-hover:text-primary">
                      {tpl.label}
                    </span>
                    <span className="text-meta font-mono text-muted-foreground tabular-nums">
                      {words}p
                    </span>
                  </div>
                  <p className="text-meta text-muted-foreground mt-0.5 leading-snug">
                    {tpl.description}
                  </p>
                </button>
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
