import type { MouseEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Copy, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useCopyLesson } from "@/hooks/useLessonLibrary";

/**
 * "Udělat kopii" and "Smazat lekci" as two icons at the right of a lesson row,
 * the same in the library and in a thematic plan (teacher's decision
 * 18. 12. 2026). Clicks never open the row's link.
 */
export function LessonRowActions({ lesson, onDelete }: { lesson: { id: string; title: string }; onDelete: () => void }) {
  const copy = useCopyLesson();
  const { toast } = useToast();
  const navigate = useNavigate();

  const stop = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const makeCopy = async (e: MouseEvent) => {
    stop(e);
    try {
      const id = await copy.mutateAsync({ lessonId: lesson.id });
      toast({ title: "Kopie je v knihovně lekcí" });
      navigate(`/lekce/${id}`);
    } catch (err) {
      toast({ title: "Kopii se nepodařilo vytvořit", description: err instanceof Error ? err.message : undefined, variant: "destructive" });
    }
  };

  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        size="icon"
        variant="ghost"
        className="text-muted-foreground hover:text-foreground"
        aria-label={`Udělat kopii lekce ${lesson.title}`}
        title="Udělat kopii"
        disabled={copy.isPending}
        onClick={makeCopy}
      >
        <Copy />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        className="text-muted-foreground hover:text-destructive"
        aria-label={`Smazat lekci ${lesson.title}`}
        title="Smazat lekci"
        onClick={(e) => {
          stop(e);
          onDelete();
        }}
      >
        <Trash2 />
      </Button>
    </div>
  );
}
