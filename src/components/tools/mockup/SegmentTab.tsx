import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { segmentImage, imageToBase64, base64ToDataUrl, type SegmentEntry } from "@/services/productMockupService";
import { FilePicker } from "./MockupShared";
import { isSafePreviewUrl } from "./safePreview";

export function SegmentTab() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [loading, setLoading] = useState(false);
  const [segments, setSegments] = useState<SegmentEntry[]>([]);
  const [destaque, setDestaque] = useState<number | null>(null);
  const mascara = destaque === null ? undefined : segments[destaque]?.mask;

  const handleSegment = async () => {
    if (!file) return toast.error("Selecione uma imagem");
    setLoading(true);
    try {
      const base64 = await imageToBase64(file);
      const data = await segmentImage(base64);
      setSegments(data.segments);
      setDestaque(null);
      toast.success(`${data.segments.length} segmentos detectados (${data.model})`);
      if (data.note) toast.info(data.note);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro inesperado");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <FilePicker id="segment-file" label="Imagem para segmentar" onFile={(f) => { setFile(f); setPreview(URL.createObjectURL(f)); setSegments([]); setDestaque(null); }} preview={preview} />
      <Button onClick={handleSegment} disabled={!file || loading} className="w-full bg-primary hover:bg-primary/90">
        {loading ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Analisando…</> : "Segmentar"}
      </Button>
      {segments.length > 0 && (
        <div className="space-y-2">
          <Label>Objetos detectados</Label>
          {mascara && isSafePreviewUrl(preview) && (
            <div className="relative w-fit mx-auto isolate">
              <img src={preview} alt="Imagem segmentada" className="max-h-80 rounded-lg" />
              {/* A máscara é branca no objeto: multiplicar escurece só o resto da foto. */}
              <img src={base64ToDataUrl(mascara)} alt="" className="absolute inset-0 h-full w-full rounded-lg mix-blend-multiply opacity-80" />
            </div>
          )}
          <div className="bg-background rounded-lg border border-border p-3 space-y-1">
            {segments.map((s, i) => (
              <button key={i} type="button" disabled={!s.mask} aria-pressed={destaque === i} onClick={() => setDestaque(destaque === i ? null : i)} className="flex w-full items-center justify-between rounded text-meta enabled:hover:bg-muted aria-pressed:bg-muted">
                <span className="text-foreground">{s.label}</span>
                <Badge variant="outline" className="text-meta">{(s.score * 100).toFixed(1)}%</Badge>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
