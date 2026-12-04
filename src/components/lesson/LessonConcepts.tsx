import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Sparkles, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useToast } from "@/hooks/use-toast";
import { setLessonConcepts } from "@/hooks/useLessonLibrary";
import { invokeAi } from "@/lib/ai";
import { gradeFromClassName } from "@/constants/schoolYear";
import type { LessonDetail } from "@/hooks/usePlanLessons";
import { useState } from "react";

interface Concept {
  id: string;
  nazev: string;
  popis: string;
  tema: string;
  hasGoals: boolean;
  misconceptions: string[];
}

/** Subjects the concept map covers (zadání v3 kap. 5.4). */
export const MAP_SUBJECT = /matemat|informat/i;

/**
 * Concepts of the concept map the lesson works with, as chips. The map is a
 * support, not a verified truth, and the card says so.
 */
export function LessonConcepts({ lesson }: { lesson: LessonDetail }) {
  const subject = lesson.courses?.subjects?.name ?? "";
  const ids = lesson.concept_ids ?? [];
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [finding, setFinding] = useState(false);

  const { data: concepts = [], isLoading } = useQuery({
    queryKey: ["lesson_concepts", subject, ids],
    queryFn: async () => {
      const { data, error } = await invokeAi<{ concepts: Concept[] }>("concepts", { body: { subject, ids } });
      if (error) throw error;
      return data?.concepts ?? [];
    },
    enabled: ids.length > 0 && !!subject,
    staleTime: 15 * 60 * 1000,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["lesson_detail", lesson.id] });

  const find = async () => {
    setFinding(true);
    const { data, error } = await invokeAi<{ concepts: Concept[] }>("concepts", {
      body: {
        subject,
        grade: gradeFromClassName(lesson.courses?.classes?.name),
        rvpCodes: lesson.rvp_outcome ? [lesson.rvp_outcome] : [],
        text: [lesson.title, lesson.topic, lesson.description, lesson.svp_outcome, lesson.goal?.title].filter(Boolean).join(" "),
      },
    });
    setFinding(false);
    if (error) {
      toast({ title: "Koncepty se nepodařilo najít", description: error.message, variant: "destructive" });
      return;
    }
    const found = data?.concepts ?? [];
    if (found.length === 0) {
      toast({ title: "V mapě konceptů jsem k lekci nic nenašel" });
      return;
    }
    await setLessonConcepts(lesson.id, found.map((c) => c.id));
    refresh();
  };

  const remove = async (id: string) => {
    await setLessonConcepts(lesson.id, ids.filter((x) => x !== id));
    refresh();
  };

  if (!MAP_SUBJECT.test(subject) && ids.length === 0) return null;

  return (
    <div className="space-y-2">
      {ids.length === 0 ? (
        <p className="text-sm text-muted-foreground">Lekce zatím nemá koncepty z mapy.</p>
      ) : isLoading ? (
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      ) : (
        <div className="flex flex-wrap gap-2">
          {concepts.map((c) => (
            <Popover key={c.id}>
              <PopoverTrigger asChild>
                <button type="button" className="inline-flex">
                  <Badge variant="secondary" className="gap-1">
                    {c.nazev}
                    {c.misconceptions.length > 0 && <span aria-label="má miskoncepce">·</span>}
                  </Badge>
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-80 space-y-2 text-sm">
                <p className="font-medium">{c.nazev}</p>
                {c.tema && <p className="text-xs text-muted-foreground">{c.tema}</p>}
                {c.popis && <p>{c.popis}</p>}
                {c.misconceptions.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">Časté miskoncepce</p>
                    <ul className="list-disc pl-4">
                      {c.misconceptions.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <Button size="sm" variant="ghost" onClick={() => remove(c.id)}>
                  <X />
                  Odebrat z lekce
                </Button>
              </PopoverContent>
            </Popover>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {MAP_SUBJECT.test(subject) && (
          <Button size="sm" variant="outline" onClick={find} disabled={finding}>
            {finding ? <Loader2 className="animate-spin" /> : <Sparkles />}
            {ids.length ? "Najít znovu" : "Najít koncepty v mapě"}
          </Button>
        )}
        <span className="text-xs text-muted-foreground">Mapa konceptů je opora, ne ověřená pravda.</span>
      </div>
    </div>
  );
}
