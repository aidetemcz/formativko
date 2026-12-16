import { useState } from "react";
import { FileText, Loader2, Upload, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { MAX_PLAN_FILES, useSetPlanFiles, type PlanFile } from "@/hooks/useCourses";
import { supabase } from "@/integrations/supabase/client";
import { buildUploadPath, createSignedUrl } from "@/lib/storage";

/**
 * "Soubory s plánem" on the plan page (variant A of the teacher's Claude
 * Design canvas, 16. 12. 2026): the files uploaded to the plan, each opened
 * through a short-lived link or taken off, and "Přidat soubor" while there
 * are fewer than MAX_PLAN_FILES.
 */
export function PlanFilesBox({ courseId, files }: { courseId: string; files: PlanFile[] }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const setFiles = useSetPlanFiles();
  const [uploading, setUploading] = useState(false);
  const fail = (title: string) => (e: unknown) =>
    toast({ title, description: e instanceof Error ? e.message : undefined, variant: "destructive" });

  const open = async (f: PlanFile) => {
    try {
      const url = await createSignedUrl("course-files", f.path);
      if (url) window.open(url, "_blank", "noopener");
    } catch (e) {
      fail("Soubor se nepodařilo otevřít")(e);
    }
  };

  const add = async (picked: File[]) => {
    const room = MAX_PLAN_FILES - files.length;
    if (picked.length > room) toast({ title: `Plán může mít nejvýš ${MAX_PLAN_FILES} souborů`, description: room > 0 ? `Nahraji jen ${room}.` : undefined });
    if (!user || room <= 0) return;
    setUploading(true);
    try {
      const added: PlanFile[] = [];
      for (const file of picked.slice(0, room)) {
        const path = buildUploadPath(user.id, file.name);
        const { error } = await supabase.storage.from("course-files").upload(path, file);
        if (error) throw error;
        added.push({ name: file.name, path });
      }
      await setFiles.mutateAsync({ id: courseId, files: [...files, ...added] });
    } catch (e) {
      fail("Soubor se nepodařilo nahrát")(e);
    } finally {
      setUploading(false);
    }
  };

  const remove = (f: PlanFile) =>
    setFiles.mutate({ id: courseId, files: files.filter((x) => x.path !== f.path) }, { onError: fail("Soubor se nepodařilo odebrat") });

  return (
    <section className="space-y-4 rounded-2xl border bg-card p-6 md:p-8">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-xl font-medium">Soubory s plánem</h2>
        <span className="text-sm text-muted-foreground">
          {files.length} z {MAX_PLAN_FILES}
        </span>
      </div>
      {files.length === 0 && (
        <p className="text-sm text-muted-foreground">Nahrajte tematický plán nebo ŠVP, ze kterého plán vychází. Z něj pak můžete vygenerovat lekce.</p>
      )}
      <ul className="space-y-2">
        {files.map((f) => (
          <li key={f.path} className="flex items-center gap-3 rounded-xl border border-input bg-background/50 px-4 py-3">
            <FileText className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <button type="button" onClick={() => open(f)} className="min-w-0 flex-1 truncate text-left text-sm hover:underline" title="Otevřít soubor">
              {f.name}
            </button>
            <button
              type="button"
              aria-label={`Odebrat ${f.name}`}
              onClick={() => remove(f)}
              className="rounded p-1 text-muted-foreground transition-colors hover:text-destructive"
            >
              <X className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
      {files.length < MAX_PLAN_FILES && (
        <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-input px-4 py-3 text-sm text-muted-foreground transition-colors hover:border-foreground hover:text-foreground">
          {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-5 w-5" aria-hidden="true" />}
          {uploading ? "Nahrávám…" : files.length === 0 ? "Nahrát soubor (PDF, Word, Excel, fotka)" : "Přidat další soubor"}
          <input
            type="file"
            multiple
            className="sr-only"
            disabled={uploading}
            accept=".pdf,.doc,.docx,.xls,.xlsx,.odt,.ods,.txt,.csv,image/*"
            onChange={(e) => {
              const picked = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (picked.length) add(picked);
            }}
          />
        </label>
      )}
    </section>
  );
}
