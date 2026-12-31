/**
 * AiStudio — Resumo IA + Perguntas sugeridas para a nota ativa, usando
 * a Edge Function `cerebro-query` já existente (com citações [n]).
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sparkles, HelpCircle, Loader2 } from "lucide-react";
import { CitedMarkdown } from "@/components/super-cerebro/CitedMarkdown";
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { useNote } from "@/services/notesService";
import { toast } from "sonner";
import { logger } from "@/lib/logger";

interface Citation {
  n: number;
  chunk_id: string;
  document_id: string | null;
  document_title: string;
  page: number | null;
  section: string | null;
  snippet: string;
  notebook_id: string | null;
  notebook_name: string | null;
}

interface CerebroResult {
  answer: string;
  citations: Citation[];
}

/** Teto de `query` no schema da edge `cerebro-query`. */
const MAX_QUERY_CHARS = 10_000;

async function askCerebro(query: string, notebookId: string | null): Promise<CerebroResult> {
  // Sem `source_ids`: a edge filtra `chunks.document_id`, e o id de uma nota nunca casa.
  const { data, error } = await supabaseExternal.functions.invoke("cerebro-query", {
    body: { query, notebook_id: notebookId, stream: false },
  });
  if (error) throw error;
  // A edge devolve o texto em `response`.
  const res = data as { response?: string; citations?: Citation[] } | null;
  if (!res?.response) throw new Error("cerebro-query sem texto na resposta");
  return { answer: res.response, citations: res.citations ?? [] };
}

export function AiStudio({ noteId, notebookId }: { noteId: string; notebookId: string }) {
  const { data: note } = useNote(noteId);
  const [summary, setSummary] = useState<CerebroResult | null>(null);
  const [questions, setQuestions] = useState<CerebroResult | null>(null);
  const [loading, setLoading] = useState<"summary" | "questions" | null>(null);

  const run = async (kind: "summary" | "questions") => {
    if (!note) return;
    // Guard: exige conteúdo mínimo para evitar chamadas caras em notas vazias.
    if (!note.body_md || note.body_md.trim().length < 20) {
      toast.error("A nota precisa ter ao menos 20 caracteres para gerar resumo/perguntas.");
      return;
    }
    setLoading(kind);
    try {
      const pedido =
        kind === "summary"
          ? `Gere um resumo executivo em português (5-8 bullets) da nota "${note.title}".`
          : `Liste 5 perguntas relevantes que ainda não têm resposta clara na nota "${note.title}".`;
      // A nota não é indexada em `chunks`: o texto dela precisa ir na própria pergunta.
      const prefixo = `${pedido} A fonte é o texto da nota abaixo, mesmo que o bloco RAG esteja vazio.\n\n--- NOTA ---\n`;
      const espaco = MAX_QUERY_CHARS - prefixo.length;
      if (note.body_md.length > espaco) {
        toast.info(`Nota longa: só os primeiros ${espaco} caracteres foram analisados.`);
      }
      const result = await askCerebro(prefixo + note.body_md.slice(0, espaco), notebookId);
      if (kind === "summary") setSummary(result);
      else setQuestions(result);
    } catch (e) {
      logger.warn("aistudio.failed", { kind, error: e instanceof Error ? e.message : String(e) });
      toast.error("Falha ao consultar o Super Cérebro");
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="p-3 space-y-4">
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-meta font-semibold flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-primary" /> Resumo IA
          </h4>
          <Button size="sm" variant="ghost" className="h-6 text-meta" disabled={loading === "summary"} onClick={() => run("summary")}>
            {loading === "summary" ? <Loader2 className="h-3 w-3 animate-spin" /> : summary ? "Regenerar" : "Gerar"}
          </Button>
        </div>
        {summary ? (
          <div className="text-meta bg-secondary/30 p-2 rounded border border-border/40">
            <CitedMarkdown text={summary.answer} citations={summary.citations} />
          </div>
        ) : (
          <p className="text-meta text-muted-foreground">Gere um resumo executivo a partir do texto da nota.</p>
        )}
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-meta font-semibold flex items-center gap-1.5">
            <HelpCircle className="h-3.5 w-3.5 text-nexus-secondary" /> Perguntas sugeridas
          </h4>
          <Button size="sm" variant="ghost" className="h-6 text-meta" disabled={loading === "questions"} onClick={() => run("questions")}>
            {loading === "questions" ? <Loader2 className="h-3 w-3 animate-spin" /> : questions ? "Regenerar" : "Gerar"}
          </Button>
        </div>
        {questions ? (
          <div className="text-meta bg-secondary/30 p-2 rounded border border-border/40">
            <CitedMarkdown text={questions.answer} citations={questions.citations} />
          </div>
        ) : (
          <p className="text-meta text-muted-foreground">Descubra gaps e próximas perguntas de pesquisa.</p>
        )}
      </section>
    </div>
  );
}
