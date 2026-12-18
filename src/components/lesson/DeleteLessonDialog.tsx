import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { useDeleteLesson } from "@/hooks/usePlanLessons";

/**
 * Delete a lesson straight from a list (the library or a plan; teacher's
 * decision 18. 12. 2026), the same way as on the lesson page: with its goal
 * and criterion, and from every class it is in.
 */
export function DeleteLessonDialog({
  lesson,
  classNames = [],
  onOpenChange,
}: {
  /** The lesson to delete; the dialog is open while it is set. */
  lesson: { id: string; title: string } | null;
  /** Classes the lesson is in, named when there are more than one. */
  classNames?: string[];
  onOpenChange: (open: boolean) => void;
}) {
  const remove = useDeleteLesson();
  const { toast } = useToast();

  const confirm = async () => {
    if (!lesson) return;
    try {
      await remove.mutateAsync(lesson.id);
      toast({ title: "Lekce smazána" });
      onOpenChange(false);
    } catch (e) {
      toast({ title: "Lekci se nepodařilo smazat", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  return (
    <AlertDialog open={!!lesson} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Smazat lekci {lesson?.title}?</AlertDialogTitle>
          <AlertDialogDescription>
            Smaže se i s cílem, kritériem a úrovněmi žáků u něj.
            {classNames.length > 1 && ` Zmizí ze všech tříd (${classNames.join(", ")}).`} Vrátit to nejde.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Zrušit</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={remove.isPending}
            onClick={(e) => {
              e.preventDefault();
              confirm();
            }}
          >
            Smazat lekci
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
