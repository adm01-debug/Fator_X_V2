import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ClipboardEvent } from 'react';
import { toast } from 'sonner';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { type PromptSectionKey, type QuickAgentForm } from '@/lib/validations/quickAgentSchema';
import { detectPromptContradictions } from '@/lib/validations/promptContradictions';
import { locateSections, insertSectionAt } from '@/lib/promptSectionLocator';
import { CompiledPromptPreview } from './CompiledPromptPreview';
import { PromptSectionChecklist } from './PromptSectionChecklist';
import { PromptSectionUsage } from './PromptSectionUsage';
import { PromptVariantSelector } from './PromptVariantSelector';
import { PromptLockEventLog, type PromptLockEvent } from './PromptLockEventLog';
import { PromptValidationFeedback } from './PromptValidationFeedback';
import { AgentLivePreviewCard } from './AgentLivePreviewCard';
import { QuickAgentTestPanel } from './QuickAgentTestPanel';
import { RealExamplePreview } from './RealExamplePreview';
import { PreflightReviewSummary } from './PreflightReviewSummary';
import { PromptHistoryPanel } from './PromptHistoryPanel';
import { PromptSectionGutter } from './PromptSectionGutter';
import { PromptHighlightOverlay } from './PromptHighlightOverlay';
import { sanitizePromptInput, PROMPT_LIMITS } from '@/lib/validations/promptSanitizer';
import { useFieldHighlight, FIELD_HIGHLIGHT_CLS } from './useFieldHighlight';
import {
  QUICK_AGENT_TEMPLATES,
  PROMPT_VARIANT_META,
  type QuickAgentType,
  type PromptVariantId,
} from '@/data/quickAgentTemplates';

const EDITOR_PADDING_LEFT = 36; // px — leaves room for the gutter

interface Props {
  form: QuickAgentForm;
  errors: Partial<Record<keyof QuickAgentForm, string>>;
  /**
   * Manual prompt edits (typing, paste, snippet insert, history restore)
   * go through this — the wizard uses it to flip the "custom locked" flag.
   * `source` distinguishes typing from clipboard paste so the lock event log
   * can render distinct entries (and so paste always forces the lock).
   */
  onPromptManualEdit: (next: string, source?: 'manual' | 'paste' | 'checklist') => void;
  onRestore: () => void;
  /**
   * Hard reset to a known-safe initial state — sanitizes and reapplies the base
   * template, clears the variant lock, and resets emoji. Confirmed via dialog.
   */
  onSafeReset: () => void;
  onApplyVariant: (id: PromptVariantId) => void;
  /** When true, the variant selector is locked into "customizado" mode. */
  customLocked: boolean;
  /** Releases the lock without changing the prompt text. */
  onUnlockCustom: () => void;
  /**
   * The variant chip to highlight as active. Computed by the wizard from
   * `selectedVariant ?? detectPromptVariant(...)` so the user's explicit
   * choice persists across sessions.
   */
  activeVariant: PromptVariantId | null;
  /** Chronological log of Custom-mode lock/unlock transitions. */
  lockEvents?: PromptLockEvent[];
  highlightField?: keyof QuickAgentForm;
  /**
   * Persisted user rule: when true, edits coming from the section checklist
   * (Inserir Persona/Escopo/Formato/Regras, batch fill) auto-release the
   * Custom lock instead of forcing a re-lock.
   */
  checklistAutoUnlock?: boolean;
  /** Skills selecionadas no wizard, repassadas ao painel de teste. */
  skillIds?: string[];
  onToggleChecklistAutoUnlock?: (next: boolean) => void;
}

export function StepQuickPrompt({
  form,
  errors,
  onPromptManualEdit,
  onRestore,
  onSafeReset,
  onApplyVariant,
  customLocked,
  onUnlockCustom,
  activeVariant,
  lockEvents,
  highlightField,
  checklistAutoUnlock,
  onToggleChecklistAutoUnlock,
  skillIds = [],
}: Props) {
  // Active variant template + label — drives the checklist's per-section snippets
  // and the "Completar com X" CTA in real time.
  const activeVariantPrompt = activeVariant
    ? (QUICK_AGENT_TEMPLATES[form.type as QuickAgentType]?.promptVariants[activeVariant]?.prompt ??
      null)
    : null;
  const activeVariantLabel = activeVariant ? PROMPT_VARIANT_META[activeVariant].label : null;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const promptHighlight = highlightField === 'prompt';
  // Tracks the source of the most recent prompt change to drive the
  // CompiledPromptPreview's pulse + auto-expand behavior.
  const [lastChangeKind, setLastChangeKind] = useState<'variant' | 'manual' | null>(null);
  // Auto-clear the flag so a re-render doesn't re-trigger animations.
  useEffect(() => {
    if (!lastChangeKind) return;
    const t = window.setTimeout(() => setLastChangeKind(null), 800);
    return () => window.clearTimeout(t);
  }, [lastChangeKind]);

  // Wrappers that record the change kind alongside the prompt mutation.
  const handleManualEdit = (next: string, source: 'manual' | 'paste' | 'checklist' = 'manual') => {
    setLastChangeKind('manual');
    onPromptManualEdit(next, source);
  };
  const handleApplyVariant = (id: PromptVariantId) => {
    setLastChangeKind('variant');
    onApplyVariant(id);
  };
  // Snapshot of the prompt before an auto-fix, used by the toast's "Desfazer".
  const prevPromptRef = useRef<string>('');
  const handleApplyFix = (fixed: string, summary: string) => {
    prevPromptRef.current = form.prompt;
    handleManualEdit(fixed);
    toast.success('Correção aplicada', {
      description: summary,
      duration: 5000,
      action: {
        label: 'Desfazer',
        onClick: () => handleManualEdit(prevPromptRef.current),
      },
    });
  };
  // Section-level pulse highlight (set briefly after a "jump to section" action).
  const [pulsedSection, setPulsedSection] = useState<PromptSectionKey | null>(null);
  // 0-indexed line of the heading we just jumped to — drives the in-editor band pulse.
  const [pulsedLine, setPulsedLine] = useState<number | null>(null);
  const sectionPulseRef = useRef<number | null>(null);

  // Coordinated scroll + focus + temporary pulse — driven by useFieldHighlight
  // for consistent behavior across all wizard steps.
  const promptPulsing = useFieldHighlight(textareaRef, promptHighlight);

  // Memoized section locations — drives gutter, overlay, and jump targets.
  const locations = useMemo(() => locateSections(form.prompt), [form.prompt]);
  const totalLines = useMemo(() => form.prompt.split('\n').length, [form.prompt]);
  // Lines (1-indexed) that contain a contradiction — drives overlay red highlight.
  const conflictLines = useMemo(() => {
    const conflicts = detectPromptContradictions(form.prompt);
    const set = new Set<number>();
    for (const c of conflicts) {
      set.add(c.lineA);
      set.add(c.lineB);
    }
    return Array.from(set);
  }, [form.prompt]);

  /**
   * Scroll the textarea to a specific 1-indexed line and select that whole line.
   * Used by the "Conflitos detectados" cards in the preflight summary.
   */
  const jumpToLine = (line: number) => {
    const lines = form.prompt.split('\n');
    const idx = Math.max(0, Math.min(lines.length - 1, line - 1));
    let start = 0;
    for (let i = 0; i < idx; i++) start += lines[i].length + 1;
    const end = start + lines[idx].length;

    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      const lineHeight = parseFloat(getComputedStyle(el).lineHeight || '0') || 16;
      el.scrollTop = Math.max(0, idx * lineHeight - el.clientHeight / 3);
      try {
        el.setSelectionRange(start, end);
      } catch {
        /* ignore */
      }
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  };

  /**
   * Insert a section snippet at its canonical position (Persona → Escopo →
   * Formato → Regras), then return the inserted heading char range so the
   * caller can focus / select it.
   */
  const insertSectionSnippet = (key: PromptSectionKey, snippet: string): [number, number] => {
    const { prompt: nextPrompt, insertedRange } = insertSectionAt(form.prompt, key, snippet);
    handleManualEdit(nextPrompt, 'checklist');
    return insertedRange;
  };

  /**
   * Scroll the textarea, place the caret on the section's heading line,
   * select that line, and apply a brief pulse highlight on the editor.
   * If the section heading isn't present yet, insert a snippet at its canonical
   * position first then jump to it.
   */
  const jumpToSection = (key: PromptSectionKey, snippetIfMissing?: string) => {
    let workingPrompt = form.prompt;
    let selRange: [number, number] | null = null;

    const existing = locations.find((l) => l.key === key);
    if ((!existing || existing.status === 'missing') && snippetIfMissing) {
      const inserted = insertSectionSnippet(key, snippetIfMissing);
      // Recompute working prompt locally for offset math (state hasn't flushed yet).
      const { prompt: np, insertedRange } = insertSectionAt(form.prompt, key, snippetIfMissing);
      workingPrompt = np;
      selRange = insertedRange;
      void inserted;
    } else if (existing && existing.status !== 'missing') {
      selRange = [existing.startChar, Math.min(workingPrompt.length, existing.endChar)];
    }

    // Visual pulse on the editor card + the heading line band.
    setPulsedSection(key);
    if (selRange) {
      const headingLine = workingPrompt.slice(0, selRange[0]).split('\n').length - 1;
      setPulsedLine(headingLine);
    }
    if (sectionPulseRef.current) window.clearTimeout(sectionPulseRef.current);
    sectionPulseRef.current = window.setTimeout(() => {
      setPulsedSection(null);
      setPulsedLine(null);
    }, 1800);

    if (!selRange) return;
    const [start, end] = selRange;

    // Approximate line index from char offset for scrollTop math.
    const linesUpTo = workingPrompt.slice(0, start).split('\n').length - 1;

    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      const lineHeight = parseFloat(getComputedStyle(el).lineHeight || '0') || 16;
      el.scrollTop = Math.max(0, linesUpTo * lineHeight - el.clientHeight / 3);
      try {
        el.setSelectionRange(start, end);
      } catch {
        /* ignore */
      }
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  };

  useEffect(
    () => () => {
      if (sectionPulseRef.current) window.clearTimeout(sectionPulseRef.current);
    },
    [],
  );

  const handleChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    const raw = e.target.value;
    // Sanitize silently against control/zero-width chars and dangerous tags.
    const result = sanitizePromptInput(raw, PROMPT_LIMITS.MAX_TOTAL);
    if (result.removedTags > 0) {
      toast.warning('Conteúdo removido por segurança', {
        description: 'Tags HTML perigosas foram filtradas do prompt.',
      });
    }
    handleManualEdit(result.clean);
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (!pasted) return;
    e.preventDefault();

    const ta = textareaRef.current;
    const selStart = ta?.selectionStart ?? form.prompt.length;
    const selEnd = ta?.selectionEnd ?? form.prompt.length;
    const before = form.prompt.slice(0, selStart);
    const after = form.prompt.slice(selEnd);
    const remainingBudget = PROMPT_LIMITS.MAX_TOTAL - (before.length + after.length);

    const result = sanitizePromptInput(pasted, Math.max(0, remainingBudget));
    const next = before + result.clean + after;
    // Force lock with source='paste' — even if `next` happens to coincide
    // exactly with one of the known variants, pasted content is treated as
    // opaque user intent and stays in custom-locked mode.
    handleManualEdit(next, 'paste');

    // Restore caret after the pasted block on next tick.
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        const pos = before.length + result.clean.length;
        textareaRef.current.selectionStart = pos;
        textareaRef.current.selectionEnd = pos;
      }
    });

    if (result.warnings.length > 0) {
      toast.warning('Texto colado ajustado', {
        description: result.warnings.join(' '),
      });
    }
  };

  // Keyboard shortcut: Cmd/Ctrl+U releases the custom lock without changing
  // the prompt text — only active while locked. Listens on window so it works
  // regardless of whether the textarea has focus, but bails when the user is
  // typing in another input/textarea/contentEditable to avoid collisions.
  useEffect(() => {
    if (!customLocked) return;
    const handler = (e: KeyboardEvent) => {
      const isUnlock =
        (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && (e.key === 'u' || e.key === 'U');
      if (!isUnlock) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isEditable =
        !!target?.isContentEditable ||
        (tag === 'INPUT' && target?.id !== 'qa-prompt') ||
        (tag === 'TEXTAREA' && target?.id !== 'qa-prompt') ||
        tag === 'SELECT';
      // Allow the shortcut from the prompt textarea itself; block from
      // unrelated inputs so we don't hijack browser/native behaviors.
      if (isEditable) return;
      e.preventDefault();
      onUnlockCustom();
      toast.success('Modo customizado destravado', {
        description: 'Detecção automática de variações reativada.',
      });
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [customLocked, onUnlockCustom]);

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-title-sm font-heading font-semibold text-foreground">
            System Prompt
          </h2>
          <p className="text-body-sm text-muted-foreground">
            Instruções de comportamento do agente.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button type="button" variant="ghost" size="sm" onClick={onRestore} className="gap-1.5">
            <RefreshCw className="h-4 w-4" className="h-3.5 w-3.5" /> Restaurar template
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5 border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                <ShieldCheck className="h-4 w-4" className="h-3.5 w-3.5" /> Reset seguro
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Resetar para estado seguro?</AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="space-y-2 text-body-sm text-muted-foreground">
                    <p>
                      Esta ação volta o <strong>system prompt</strong> e o{' '}
                      <strong>preview do agente</strong> para o template base do tipo selecionado,
                      em um estado conhecido e validado.
                    </p>
                    <ul className="list-disc pl-5 space-y-1 text-meta">
                      <li>Substitui o prompt atual pelo template padrão (sanitizado).</li>
                      <li>Limpa a variação ativa e o bloqueio "customizado".</li>
                      <li>Restaura o emoji do tipo de agente.</li>
                      <li>Mantém nome, missão, descrição e modelo intactos.</li>
                    </ul>
                    <p className="text-meta text-destructive">
                      Suas edições atuais no prompt serão perdidas — considere salvar uma versão
                      antes.
                    </p>
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => {
                    setLastChangeKind('variant');
                    onSafeReset();
                  }}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  Resetar agora
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      <PromptVariantSelector className="h-4 w-4"
        type={form.type as QuickAgentType}
        activeVariant={activeVariant}
        onSelect={handleApplyVariant}
        customLocked={customLocked}
        onUnlock={onUnlockCustom}
        currentPrompt={form.prompt}
      />

      {lockEvents && lockEvents.length > 0 && <PromptLockEventLog className="h-4 w-4" events={lockEvents} />}

      <div
        className={`nexus-card space-y-3 transition-shadow ${
          pulsedSection
            ? 'ring-2 ring-nexus-amber/60 shadow-[0_0_0_4px_hsl(var(--nexus-amber)/0.15)]'
            : ''
        }`}
      >
        <Label htmlFor="qa-prompt" className="sr-only">
          System prompt
        </Label>
        {pulsedSection && (
          <div
            role="status"
            aria-live="polite"
            className="text-meta text-nexus-amber bg-nexus-amber/10 border border-nexus-amber/30 rounded-md px-2.5 py-1 flex items-center justify-between gap-2"
          >
            <span>
              📍 Ancorado em{' '}
              <strong>## {pulsedSection.charAt(0).toUpperCase() + pulsedSection.slice(1)}</strong> —
              corrija e clique para sair.
            </span>
          </div>
        )}
        <div className="relative">
          <PromptSectionGutter
            locations={locations}
            totalLines={totalLines}
            activeKey={pulsedSection}
            onJump={(loc) =>
              jumpToSection(loc.key, loc.status === 'missing' ? `## ${loc.label}\n- ` : undefined)
            }
          />
          <PromptHighlightOverlay className="h-4 w-4"
            prompt={form.prompt}
            locations={locations}
            textareaRef={textareaRef}
            paddingLeftPx={EDITOR_PADDING_LEFT}
            conflictLines={conflictLines}
            pulseLines={pulsedLine != null ? [pulsedLine] : undefined}
          />
          <Textarea className="h-4 w-4"
            ref={textareaRef}
            id="qa-prompt"
            value={form.prompt}
            onChange={handleChange}
            onPaste={handlePaste}
            rows={16}
            maxLength={PROMPT_LIMITS.MAX_TOTAL}
            aria-invalid={!!errors.prompt}
            aria-describedby="qa-prompt-feedback"
            placeholder="## Persona&#10;...&#10;&#10;## Escopo&#10;...&#10;&#10;## Formato&#10;...&#10;&#10;## Regras&#10;..."
            style={{
              paddingLeft: EDITOR_PADDING_LEFT,
              position: 'relative',
              zIndex: 2,
              background: 'transparent',
            }}
            className={`bg-secondary/50 border-border/50 font-mono text-meta leading-relaxed resize-none ${
              errors.prompt ? 'border-destructive' : ''
            } ${promptPulsing ? FIELD_HIGHLIGHT_CLS : ''} ${
              pulsedSection ? 'border-nexus-amber/50' : ''
            }`}
          />
          {(() => {
            // Floating pending-sections pill — bottom-right of the editor box.
            // Counts both 'missing' and 'thin' so the user sees a single
            // actionable number; clicking jumps to the first incomplete one.
            const pending = locations.filter((l) => l.status !== 'ok');
            if (pending.length === 0) return null;
            const first = pending[0];
            return (
              <button
                type="button"
                onClick={() =>
                  jumpToSection(
                    first.key,
                    first.status === 'missing' ? `## ${first.label}\n- ` : undefined,
                  )
                }
                aria-label={`${pending.length} seção(ões) pendente(s). Ir para ${first.label}.`}
                className="absolute bottom-2 right-2 z-10 flex items-center gap-1.5 rounded-full bg-nexus-amber/15 hover:bg-nexus-amber/25 border border-nexus-amber/40 px-2.5 py-1 text-meta font-medium text-nexus-amber shadow-nexus-sm backdrop-blur transition-colors animate-fade-in"
              >
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-nexus-amber opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-nexus-amber" />
                </span>
                {pending.length} {pending.length === 1 ? 'seção pendente' : 'seções pendentes'}
                <span className="text-nexus-amber/70">· ir para {first.label}</span>
              </button>
            );
          })()}
        </div>
        {errors.prompt && (
          <div className="text-meta text-destructive" role="alert">
            {errors.prompt}
          </div>
        )}
        <div id="qa-prompt-feedback">
          <PromptValidationFeedback className="h-4 w-4"
            prompt={form.prompt}
            onApplyFix={handleApplyFix}
            onJumpToLine={jumpToLine}
          />
        </div>
      </div>

      <PromptSectionChecklist
        prompt={form.prompt}
        activeVariantPrompt={activeVariantPrompt}
        activeVariantLabel={activeVariantLabel}
        customLocked={customLocked}
        autoUnlockEnabled={checklistAutoUnlock}
        onToggleAutoUnlock={onToggleChecklistAutoUnlock}
        onInsert={(snippet, key) => {
          if (key) {
            const { prompt: nextPrompt, insertedRange } = insertSectionAt(
              form.prompt,
              key,
              snippet,
            );
            handleManualEdit(nextPrompt, 'checklist');
            // Place the caret at the start of the body (just after the
            // heading line) so the user can immediately start typing inside
            // the inserted block instead of overtyping the heading.
            const bodyStart = Math.min(insertedRange[1] + 1, nextPrompt.length);
            requestAnimationFrame(() => {
              const el = textareaRef.current;
              if (!el) return;
              el.focus({ preventScroll: true });
              try {
                el.setSelectionRange(bodyStart, bodyStart);
              } catch {
                /* ignore */
              }
              const linesUpTo = nextPrompt.slice(0, bodyStart).split('\n').length - 1;
              const lh = parseFloat(getComputedStyle(el).lineHeight || '0') || 16;
              el.scrollTop = Math.max(0, linesUpTo * lh - el.clientHeight / 3);
            });
          } else {
            handleManualEdit(form.prompt + snippet, 'checklist');
          }
        }}
        onInsertBatch={(items) => {
          // Splice every snippet onto a shared working buffer so each
          // `insertSectionAt` sees the previous inserts (canonical order is
          // preserved by REQUIRED_PROMPT_SECTIONS). Without this, a sequence
          // of `onInsert` calls would all use the stale `form.prompt` and
          // collide on the same insertChar.
          let working = form.prompt;
          let lastRange: [number, number] | null = null;
          for (const it of items) {
            const { prompt: next, insertedRange } = insertSectionAt(working, it.key, it.snippet);
            working = next;
            // Translate the new range into the *final* buffer coords as we go
            // — since each subsequent splice happens after this one, ranges
            // already inserted stay valid and the latest range is final.
            lastRange = insertedRange;
          }
          handleManualEdit(working, 'checklist');
          if (lastRange) {
            const bodyStart = Math.min(lastRange[1] + 1, working.length);
            requestAnimationFrame(() => {
              const el = textareaRef.current;
              if (!el) return;
              el.focus({ preventScroll: true });
              try {
                el.setSelectionRange(bodyStart, bodyStart);
              } catch {
                /* ignore */
              }
              const linesUpTo = working.slice(0, bodyStart).split('\n').length - 1;
              const lh = parseFloat(getComputedStyle(el).lineHeight || '0') || 16;
              el.scrollTop = Math.max(0, linesUpTo * lh - el.clientHeight / 3);
            });
          }
        }}
        onJumpToSection={jumpToSection}
      />

      <PromptSectionUsage className="h-4 w-4" prompt={form.prompt} onJumpToSection={jumpToSection} />

      <PromptHistoryPanel
        prompt={form.prompt}
        type={form.type}
        onRestore={(restored) => handleManualEdit(restored)}
      />

      <AgentLivePreviewCard className="h-4 w-4" form={form} />

      {/* Pre-flight review summary — quick "ready to create?" snapshot */}
      <PreflightReviewSummary className="h-4 w-4"
        form={form}
        onJumpToSection={jumpToSection}
        onJumpToLine={jumpToLine}
      />

      {/* Consolidated prompt preview — final text the LLM will receive (open by default on the last step) */}
      <CompiledPromptPreview className="h-4 w-4"
        form={form}
        defaultOpen
        lastChangeKind={lastChangeKind}
        activeVariantLabel={customLocked ? 'Customizado' : activeVariantLabel}
      />

      {/* Real example mode — full payload (system + user + params) as the gateway will receive it */}
      <RealExamplePreview className="h-4 w-4"
        form={form}
        activeVariantLabel={customLocked ? 'Customizado' : activeVariantLabel}
        lastChangeKind={lastChangeKind}
      />

      {/* Bateria de testes — múltiplas execuções comparativas contra o LLM */}
      <QuickAgentTestPanel className="h-4 w-4" form={form} skillIds={skillIds} />
    </div>
  );
}
