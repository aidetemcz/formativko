import { useNavigate } from "react-router-dom";
import { Loader2, Paperclip, Sparkles, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PLAN_FILE_TYPES } from "@/hooks/usePlanAttachment";
import type { WizardPrefill, WizardSource } from "@/pages/LessonPlanWizard";

export function AttachPlanButton({ reading, onFile }: { reading: boolean; onFile: (f: File) => void }) {
  return (
    <Button asChild variant="ghost" size="sm" disabled={reading} className="rounded-full text-muted-foreground">
      <label className="cursor-pointer">
        {reading ? <Loader2 className="animate-spin" /> : <Paperclip />}
        {reading ? "Čtu soubor…" : "Přiložit plán nebo ŠVP"}
        <input
          type="file"
          className="hidden"
          accept={PLAN_FILE_TYPES}
          aria-label="Přiložit tematický plán nebo ŠVP"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFile(f);
            e.target.value = "";
          }}
        />
      </label>
    </Button>
  );
}

export function PlanAttachmentCard({
  fileName,
  source,
  onClose,
}: {
  fileName: string;
  source: WizardSource;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const weeks = source.rows.length;
  const prefill: WizardPrefill = { fileName, source };
  return (
    <div className="rounded-xl border border-brand/30 bg-brand-soft/40 p-3 sm:p-4">
      <div className="mb-2 flex items-center gap-2">
        <Badge variant="plain" className="bg-brand-soft text-brand-strong">
          {source.kind === "tp" ? "Tematický plán" : source.kind === "svp" ? "ŠVP" : "Podklad"}
        </Badge>
        <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{fileName}</span>
        <Button size="icon" variant="ghost" aria-label="Zavřít" onClick={onClose}>
          <X />
        </Button>
      </div>
      <p className="text-sm">
        {source.summary || `${weeks} řádků plánu.`} Kolik lekcí chcete naplánovat a pro kterou třídu?
      </p>
      <Button size="sm" className="mt-3" onClick={() => navigate("/lekce/novy-plan", { state: prefill })}>
        <Sparkles />
        Otevřít v generátoru
      </Button>
    </div>
  );
}
