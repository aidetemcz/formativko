import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { invokeAi } from "@/lib/ai";
import { buildUploadPath, createSignedUrl, EDGE_FUNCTION_URL_TTL_SECONDS } from "@/lib/storage";
import type { WizardSource } from "@/pages/LessonPlanWizard";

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

