import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, Paperclip, Sparkles, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { invokeAi } from "@/lib/ai";
import { buildUploadPath, createSignedUrl, EDGE_FUNCTION_URL_TTL_SECONDS } from "@/lib/storage";
import type { WizardPrefill, WizardSource } from "@/pages/LessonPlanWizard";

export const PLAN_FILE_TYPES = ".xlsx,.csv,.docx,.txt,application/pdf,image/*";

/**
 * A thematic plan or ŠVP attached on the welcome page (zadání v3 kap. 5.6):
 * Buddy says briefly what it sees and offers the generator, prefilled. The
 * lessons are made in the wizard, not in the chat.
 */
export function usePlanAttachment() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [reading, setReading] = useState(false);
  const [attached, setAttached] = useState<{ fileName: string; source: WizardSource } | null>(null);

  const attach = async (file: File) => {
    if (!user) return;
    setReading(true);
    try {
      const path = buildUploadPath(user.id, file.name);
      const { error } = await supabase.storage.from("course-files").upload(path, file, { contentType: file.type || undefined });
      if (error) throw error;
      const fileUrl = await createSignedUrl("course-files", path, EDGE_FUNCTION_URL_TTL_SECONDS);
      const { data, error: e2 } = await invokeAi<WizardSource>("plan-rows", { body: { mode: "source", fileUrl } });
      if (e2) throw e2;
      if (!data?.rows?.length) throw new Error("V souboru jsem nenašel tematický plán ani učivo ze ŠVP.");
      setAttached({ fileName: file.name, source: data });
    } catch (e) {
      toast({ title: "Soubor se nepodařilo přečíst", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    } finally {
      setReading(false);
    }
  };

  return { reading, attached, attach, clear: () => setAttached(null) };
}

export function AttachPlanButton({ reading, onFile }: { reading: boolean; onFile: (f: File) => void }) {
  return (
    <Button asChild variant="ghost" size="sm" disabled={reading}>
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
