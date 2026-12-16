import { useRef, useState } from "react";
import { Camera, CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Photos per pupil and session; the server enforces the same limit. */
const MAX_PUPIL_PHOTOS = 3;

/** Scale a phone photo down in the browser so it fits the upload limit; the server cleans it again. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), "image/jpeg", 0.85));
  } catch {
    return file;
  }
}

/**
 * "Přidat fotku své práce" (zadání v3 kap. 5.11): the phone's camera, at most
 * three photos per pupil and session. The teacher sees them in
 * "Ke schválení" before they become proofs.
 */
export function PhotoUpload({ token, studentId }: { token: string; studentId: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [sent, setSent] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const left = MAX_PUPIL_PHOTOS - sent;

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setSending(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("token", token);
      form.append("studentId", studentId);
      form.append("file", await shrink(file), "fotka.jpg");
      const res = await fetch("/api/pupil-upload", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Fotku se nepodařilo poslat. Zkus to prosím znovu.");
      setSent((n) => (typeof data.left === "number" ? MAX_PUPIL_PHOTOS - data.left : n + 1));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fotku se nepodařilo poslat.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-3">
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        data-testid="photo-input"
        onChange={(e) => {
          upload(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {sent > 0 && (
        <p className="flex items-center justify-center gap-2 text-sm">
          <CheckCircle2 className="h-4 w-4 text-primary" />
          {sent === 1 ? "Fotka odeslaná." : `Odesláno fotek: ${sent}.`}
        </p>
      )}
      {left > 0 ? (
        <Button size="lg" variant={sent > 0 ? "outline" : "default"} className="self-start" disabled={sending} onClick={() => input.current?.click()}>
          {sending ? <Loader2 className="animate-spin" /> : <Camera />}
          {sent > 0 ? "Přidat další fotku" : "Přidat fotku své práce"}
        </Button>
      ) : (
        <p className="text-center text-sm text-muted-foreground">Víc fotek už poslat nejde.</p>
      )}
      {error && <p className="text-center text-sm text-destructive">{error}</p>}
      <p className="text-center text-xs text-muted-foreground">Fotku uvidí jen tvůj učitel. Nejvýš {MAX_PUPIL_PHOTOS} fotky.</p>
    </div>
  );
}
