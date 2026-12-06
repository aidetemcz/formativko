import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, Check, FileUp, Loader2, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { queueScan, readPaperPage, readScanPage } from "@/hooks/usePendingItems";
import { preparePages, type PaperPage } from "@/lib/paperImages";
import type { ScanPage } from "@/lib/pending";

interface Row {
  key: string;
  name: string;
  qr: boolean;
  state: "waiting" | "reading" | "done" | "error";
  note: string;
}

/**
 * Upload photos or PDFs of paper (zadání v3 kap. 5.10). `papir`: filled-in
 * propustky and progress-book pages — the QR names pupil and lesson; sheets
 * without QR are matched by name within the lesson's class (so they need
 * `lessonId`). `sken`: pages of pupils' work for a lesson, split by pupil.
 * Nothing is saved as a proof here: everything goes to "Ke schválení".
 */
export function PaperUploadDialog({
  open,
  onOpenChange,
  mode,
  lesson,
  classId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "papir" | "sken";
  lesson?: { id: string; title: string } | null;
  classId?: string | null;
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [queued, setQueued] = useState(0);

  useEffect(() => {
    if (open) {
      setRows([]);
      setQueued(0);
    }
  }, [open]);

  const patch = (key: string, change: Partial<Row>) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...change } : r)));

  const run = async (files: File[]) => {
    if (!user || files.length === 0) return;
    setBusy(true);
    try {
      const pages: { key: string; page: PaperPage }[] = [];
      await preparePages(files, (page) => {
        const key = crypto.randomUUID();
        pages.push({ key, page });
        setRows((prev) => [...prev, { key, name: page.name, qr: !!page.code, state: "waiting", note: "" }]);
      });

      const scanned: (ScanPage | null)[] = new Array(pages.length).fill(null);
      // Three at a time, so a whole class does not hit the function limit at once.
      let next = 0;
      const worker = async () => {
        while (next < pages.length) {
          const i = next++;
          const { key, page } = pages[i];
          patch(key, { state: "reading" });
          try {
            if (mode === "sken") {
              scanned[i] = await readScanPage(user.id, page, { lessonId: lesson!.id, classId });
              patch(key, {
                state: "done",
                note: scanned[i]!.student_id ? "žák rozpoznán" : scanned[i]!.continues ? "pokračování předchozí stránky" : "žák nerozpoznán",
              });
            } else {
              const r = await readPaperPage(user.id, page, { lessonId: lesson?.id, classId });
              setQueued((n) => n + 1);
              patch(key, {
                state: "done",
                note: r.qr
                  ? r.kind === "kniha"
                    ? "stránka knihy pokroku"
                    : "propustka"
                  : r.matched
                    ? "bez QR, žák podle jména – zkontrolujte"
                    : "bez QR, žáka vyberte ve frontě",
              });
            }
          } catch (e) {
            patch(key, { state: "error", note: e instanceof Error ? e.message : "Nepodařilo se přečíst." });
          }
        }
      };
      await Promise.all([worker(), worker(), worker()]);

      if (mode === "sken") {
        const ok = scanned.filter(Boolean) as ScanPage[];
        const n = await queueScan(user.id, ok, { lessonId: lesson!.id, lessonTitle: lesson!.title, classId });
        setQueued(n);
      }
      queryClient.invalidateQueries({ queryKey: ["pending_items"] });
    } catch (e) {
      toast({ title: "Soubory se nepodařilo zpracovat", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const done = !busy && rows.length > 0;

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{mode === "sken" ? "Nahrát sken práce žáků" : "Nahrát vyplněné propustky a knihy pokroku"}</DialogTitle>
          <DialogDescription>
            {mode === "sken"
              ? "Nahrajte PDF nebo fotky stránek (sešity, pracovní listy). Aplikace je rozdělí po žácích podle QR, přezdívky nebo napsaného jména a ke každému navrhne důkaz."
              : "Vyfoťte každý list zvlášť, nebo nahrajte PDF ze skeneru. Žáka a lekci pozná aplikace z QR kódu, AI čte jen zaškrtnuté schody a komentáře."}{" "}
            Všechno skončí ve frontě Ke schválení, uloží se až po vašem schválení.
          </DialogDescription>
        </DialogHeader>

        <input
          ref={input}
          type="file"
          accept="image/*,application/pdf"
          multiple
          className="hidden"
          onChange={(e) => {
            run(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <Button variant="outline" onClick={() => input.current?.click()} className="self-start" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <FileUp />}
          Vybrat fotky nebo PDF
        </Button>

        {rows.length > 0 && (
          <ul className="space-y-1.5 text-sm">
            {rows.map((r) => (
              <li key={r.key} className="flex items-center gap-2">
                {r.state === "done" ? (
                  <Check className="h-4 w-4 shrink-0" aria-label="Hotovo" />
                ) : r.state === "error" ? (
                  <AlertCircle className="h-4 w-4 shrink-0 text-destructive" aria-label="Chyba" />
                ) : (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" aria-label="Čtu" />
                )}
                <span className="min-w-0 flex-1 truncate">{r.name}</span>
                {r.qr && <QrCode className="h-4 w-4 shrink-0 text-muted-foreground" aria-label="QR kód přečten" />}
                <span className={r.state === "error" ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>{r.note}</span>
              </li>
            ))}
          </ul>
        )}

        <DialogFooter>
          {done && queued > 0 && (
            <Button asChild>
              <Link to="/dukazy?tab=ke-schvaleni" onClick={() => onOpenChange(false)}>
                Otevřít frontu Ke schválení ({queued})
              </Link>
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Zavřít
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
