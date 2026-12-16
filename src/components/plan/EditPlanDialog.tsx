import { useEffect, useState } from "react";
import { Copy, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FilterChip } from "@/components/shared/FilterChip";
import { useClasses } from "@/hooks/useClasses";
import { useSubjects } from "@/hooks/useSubjects";
import { useUpdateCourse, type Course } from "@/hooks/useCourses";
import { useToast } from "@/hooks/use-toast";

/**
 * "Upravit plán" from the pencil by the plan's title (variant A, 16. 12. 2026):
 * name, class and subject, plus "Duplikovat pro třídu" and "Smazat plán",
 * which moved here from the page's header.
 */
export function EditPlanDialog({
  course,
  open,
  onOpenChange,
  onDuplicate,
  onDelete,
}: {
  course: Course;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const { toast } = useToast();
  const { data: classes = [] } = useClasses();
  const { data: subjects = [] } = useSubjects();
  const update = useUpdateCourse();
  const [name, setName] = useState(course.name);
  const [classId, setClassId] = useState(course.class_id);
  const [subjectId, setSubjectId] = useState(course.subject_id);

  useEffect(() => {
    if (open) {
      setName(course.name);
      setClassId(course.class_id);
      setSubjectId(course.subject_id);
    }
  }, [open, course]);

  const save = () =>
    update.mutate(
      { id: course.id, name: name.trim(), classId, subjectId },
      {
        onSuccess: () => onOpenChange(false),
        onError: (e) => toast({ title: "Plán se nepodařilo uložit", description: e.message, variant: "destructive" }),
      },
    );

  // The plan's own class stays offered even when it is archived.
  const classOptions = classes.some((c) => c.id === course.class_id) || !course.classes ? classes : [...classes, { id: course.class_id, name: course.classes.name, teacher_id: "" }];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Upravit plán</DialogTitle>
        </DialogHeader>
        <div className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="plan-name">Název plánu</Label>
            <Input id="plan-name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && name.trim() && save()} />
          </div>
          <div className="space-y-2">
            <Label>Třída</Label>
            <div className="flex flex-wrap gap-2">
              {classOptions.map((c) => (
                <FilterChip key={c.id} label={c.name} active={classId === c.id} onToggle={() => setClassId(c.id)} />
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <Label>Předmět</Label>
            <div className="flex flex-wrap gap-2">
              {subjects.map((s) => (
                <FilterChip key={s.id} label={s.name} active={subjectId === s.id} onToggle={() => setSubjectId(s.id)} />
              ))}
            </div>
          </div>
          <div className="space-y-3 border-t pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-xs text-sm text-muted-foreground">Plán se stejnými lekcemi pro jinou třídu, třeba na další rok.</p>
              <Button variant="outline" onClick={onDuplicate}>
                <Copy />
                Duplikovat pro třídu
              </Button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-xs text-sm text-muted-foreground">Smaže jen plán, lekce zůstanou v knihovně i ve třídě.</p>
              <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={onDelete}>
                <Trash2 />
                Smazat plán
              </Button>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Zrušit
          </Button>
          <Button onClick={save} disabled={!name.trim() || !classId || !subjectId || update.isPending}>
            {update.isPending && <Loader2 className="animate-spin" />}
            Uložit
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
