import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FilterSelect } from "@/components/shared/FilterSelect";
import { useSubjects } from "@/hooks/useSubjects";
import { useCreateLibraryLesson } from "@/hooks/useLessonLibrary";
import { useToast } from "@/hooks/use-toast";
import { SCHOOL_MONTHS, schoolMonthOf } from "@/constants/schoolYear";

const NONE = "none";

/**
 * "Nová lekce" in Učivo → Lekce (teacher's decision 16. 12. 2026, like "Nový
 * plán" and "Nový předmět"): name, subject, month and a short description;
 * the lesson opens right away and gets its goal, criterion, course and class
 * on its page. Planning many lessons from a plan stays in the generator.
 */
export function NewLessonDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { data: subjects = [] } = useSubjects();
  const create = useCreateLibraryLesson();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [title, setTitle] = useState("");
  const [subjectId, setSubjectId] = useState(NONE);
  // The month running now by default (July and August count as September).
  const [month, setMonth] = useState<string>(() => schoolMonthOf(new Date()));
  const [description, setDescription] = useState("");

  const submit = async () => {
    if (!title.trim()) return;
    try {
      const id = await create.mutateAsync({
        title: title.trim(),
        subjectId: subjectId === NONE ? null : subjectId,
        month: month === NONE ? null : month,
        description: description.trim(),
      });
      onOpenChange(false);
      setTitle("");
      setDescription("");
      navigate(`/lekce/${id}`);
    } catch (e) {
      toast({ title: "Lekci se nepodařilo vytvořit", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nová lekce</DialogTitle>
          <DialogDescription>
            Cíl, kritérium a průběh hodiny doplníte v detailu lekce, tam ji také přiřadíte třídě.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="new-lesson-title">Název lekce</Label>
            <Input
              id="new-lesson-title"
              autoFocus
              placeholder="Např. Sčítání s přechodem přes desítku"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submit()}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <FilterSelect
              label="Předmět"
              value={subjectId}
              onChange={setSubjectId}
              options={[{ value: NONE, label: "Bez předmětu" }, ...subjects.map((s) => ({ value: s.id, label: s.name }))]}
              className=""
            />
            <FilterSelect
              label="Měsíc"
              value={month}
              onChange={setMonth}
              options={[{ value: NONE, label: "Bez měsíce" }, ...SCHOOL_MONTHS.map((m) => ({ value: m, label: m }))]}
              className=""
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new-lesson-description">Popis (nepovinné)</Label>
            <Textarea
              id="new-lesson-description"
              placeholder="Co se v lekci bude dít. Z popisu pak Tiny navrhne cíl."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <p className="text-sm text-muted-foreground">
            Více lekcí najednou z tematického plánu nebo ŠVP?{" "}
            <Link to="/lekce/novy-plan" className="text-foreground underline underline-offset-2">
              Naplánovat lekce z plánu
            </Link>
          </p>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Zrušit
          </Button>
          <Button onClick={submit} disabled={!title.trim() || create.isPending}>
            {create.isPending && <Loader2 className="animate-spin" />}
            Vytvořit lekci
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
