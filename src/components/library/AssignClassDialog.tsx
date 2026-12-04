import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FilterSelect } from "@/components/shared/FilterSelect";
import { useClasses } from "@/hooks/useClasses";
import { useAssignLessonToClass } from "@/hooks/useLessonLibrary";
import { useToast } from "@/hooks/use-toast";

/** "Přiřadit třídě": the lesson joins the class's plan of the same subject. */
export function AssignClassDialog({
  lessonId,
  lessonTitle,
  usedIn,
  open,
  onOpenChange,
}: {
  lessonId: string;
  lessonTitle: string;
  /** Classes the lesson is already in. */
  usedIn: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data: classes = [] } = useClasses();
  const assign = useAssignLessonToClass();
  const { toast } = useToast();
  const options = classes.filter((c) => !usedIn.includes(c.id)).map((c) => ({ value: c.id, label: c.name }));
  const [classId, setClassId] = useState("");
  const chosen = options.some((o) => o.value === classId) ? classId : options[0]?.value ?? "";

  const submit = async () => {
    if (!chosen) return;
    try {
      await assign.mutateAsync({ lessonId, classId: chosen });
      toast({ title: `Lekce je v třídě ${classes.find((c) => c.id === chosen)?.name ?? ""}` });
      onOpenChange(false);
    } catch (e) {
      toast({ title: "Lekci se nepodařilo přiřadit", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Přiřadit třídě</DialogTitle>
          <DialogDescription>
            „{lessonTitle}“ se přidá do tematického plánu třídy. Úpravy lekce se pak projeví ve všech jejích třídách; „probráno“,
            QR a úrovně žáků má každá třída své.
          </DialogDescription>
        </DialogHeader>
        {options.length === 0 ? (
          <p className="text-sm text-muted-foreground">Lekce už je ve všech vašich třídách.</p>
        ) : (
          <FilterSelect label="Třída" value={chosen} onChange={setClassId} options={options} className="" />
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Zrušit
          </Button>
          <Button onClick={submit} disabled={!chosen || assign.isPending}>
            {assign.isPending && <Loader2 className="animate-spin" />}
            Přiřadit
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
