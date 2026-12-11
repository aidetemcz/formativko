import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FilterSelect } from "@/components/shared/FilterSelect";
import { useClasses } from "@/hooks/useClasses";
import { useAssignPlanToClass, useDeleteCourse } from "@/hooks/useCourses";
import { useToast } from "@/hooks/use-toast";
import { reusedPlanName } from "@/lib/plans";

export interface PlanRef {
  id: string;
  name: string;
  subject?: string;
  classId?: string;
}

/** "Duplikovat pro třídu": a new plan for that class with the same lessons in the same order. */
export function ReusePlanDialog({ plan, onOpenChange }: { plan: PlanRef | null; onOpenChange: (open: boolean) => void }) {
  const { data: classes = [] } = useClasses();
  const reuse = useAssignPlanToClass();
  const { toast } = useToast();
  const navigate = useNavigate();
  const options = classes.filter((c) => c.id !== plan?.classId).map((c) => ({ value: c.id, label: c.name }));
  const [classId, setClassId] = useState("");
  const [name, setName] = useState<string | null>(null);
  const chosen = options.some((o) => o.value === classId) ? classId : options[0]?.value ?? "";
  const className = classes.find((c) => c.id === chosen)?.name;
  const planName = name ?? reusedPlanName(plan?.subject, className);

  const close = (open: boolean) => {
    if (!open) {
      setClassId("");
      setName(null);
    }
    onOpenChange(open);
  };

  const submit = async () => {
    if (!plan || !chosen || !planName.trim()) return;
    try {
      const id = await reuse.mutateAsync({ courseId: plan.id, classId: chosen, name: planName.trim() });
      toast({ title: `Plán je teď i ve třídě ${className ?? ""}` });
      close(false);
      navigate(`/plany/${id}`);
    } catch (e) {
      toast({ title: "Plán se nepodařilo duplikovat", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  return (
    <Dialog open={!!plan} onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Duplikovat plán pro jinou třídu</DialogTitle>
          <DialogDescription>
            Třída dostane nový plán se stejnými lekcemi ve stejném pořadí, všechny jako naplánované. Lekce jsou sdílené: když
            některou upravíte, změní se v obou třídách. Úrovně a důkazy žáků zůstávají u každé třídy zvlášť.
          </DialogDescription>
        </DialogHeader>
        {options.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nemáte jinou třídu. Nejdřív ji založte v části Třídy a žáci.</p>
        ) : (
          <div className="space-y-4">
            <FilterSelect label="Třída" value={chosen} onChange={setClassId} options={options} className="" />
            <div className="space-y-1.5">
              <Label htmlFor="reuse-plan-name">Název nového plánu</Label>
              <Input id="reuse-plan-name" value={planName} onChange={(e) => setName(e.target.value)} />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => close(false)}>
            Zrušit
          </Button>
          <Button onClick={submit} disabled={!chosen || !planName.trim() || reuse.isPending}>
            {reuse.isPending && <Loader2 className="animate-spin" />}
            Duplikovat plán
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** "Smazat plán": the lessons stay in the library and in the class, with pupils' levels and proofs. */
export function DeletePlanDialog({
  plan,
  onOpenChange,
  onDeleted,
}: {
  plan: PlanRef | null;
  onOpenChange: (open: boolean) => void;
  onDeleted?: () => void;
}) {
  const remove = useDeleteCourse();
  const { toast } = useToast();
  return (
    <AlertDialog open={!!plan} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Smazat plán „{plan?.name}“?</AlertDialogTitle>
          <AlertDialogDescription>
            Smaže se jen plán. Jeho lekce zůstanou v záložce Lekce i ve třídě, stejně jako úrovně a důkazy žáků.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Zrušit</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={() => {
              if (!plan) return;
              remove.mutate(plan.id, {
                onSuccess: () => {
                  toast({ title: "Plán je smazaný" });
                  onDeleted?.();
                },
                onError: (e) => toast({ title: "Plán se nepodařilo smazat", description: e.message, variant: "destructive" }),
              });
            }}
          >
            Smazat plán
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
