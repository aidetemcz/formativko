import { useEffect, useState } from "react";
import { Check, Loader2, RotateCcw, Sparkles, Trash2, UserRoundCog } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LevelChip } from "@/components/shared/LevelChip";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import {
  draftIndividualization,
  useDeleteIndividualization,
  useEligiblePupils,
  useIndividualizations,
  useSaveIndividualization,
  type EligiblePupil,
  type Individualization,
} from "@/hooks/useIndividualizations";
import type { LessonDetail } from "@/hooks/usePlanLessons";
import { useQueryClient } from "@tanstack/react-query";
import { getScale } from "@/constants/scales";
import { supportGroupLabel } from "@/constants/supportNeeds";
import { runQueue, type GenerationStatus } from "@/lib/lessonGeneration";

function needsLabel(p: Pick<EligiblePupil, "support_groups" | "gifted">) {
  return [...p.support_groups.map((g) => g.toUpperCase()), p.gifted ? "nadání" : ""].filter(Boolean).join(" · ");
}

function PickDialog({
  lesson,
  pupils,
  done,
  open,
  onOpenChange,
}: {
  lesson: LessonDetail;
  pupils: EligiblePupil[];
  done: Set<string>;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [includeNotes, setIncludeNotes] = useState(false);
  const [status, setStatus] = useState<Record<string, { state: GenerationStatus; error?: string }>>({});
  const [running, setRunning] = useState(false);
  useEffect(() => {
    if (open) {
      setChosen(new Set(pupils.filter((p) => !done.has(p.id)).map((p) => p.id)));
      setStatus({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const run = async () => {
    if (!user) return;
    setRunning(true);
    await runQueue(
      pupils.filter((p) => chosen.has(p.id)),
      (p) => draftIndividualization(user.id, lesson.id, p.id, includeNotes),
      (id, state, error) => setStatus((prev) => ({ ...prev, [id]: { state, error } })),
    );
    setRunning(false);
    queryClient.invalidateQueries({ queryKey: ["individualizations", lesson.id] });
    toast({ title: "Návrhy jsou připravené ke kontrole" });
  };

  const finished = Object.values(status).length > 0 && !running;

  return (
    <Dialog open={open} onOpenChange={(o) => !running && onOpenChange(o)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Individualizovat lekci</DialogTitle>
          <DialogDescription>
            Pro žáky s podpůrnými opatřeními a nadané žáky navrhne Buddy upravená kritéria, znění škály a poznámky k hodině. AI uvidí
            jen přezdívku, skupinu, stupeň podpory a přístup k úkolům.
          </DialogDescription>
        </DialogHeader>
        <ul className="max-h-72 space-y-1.5 overflow-y-auto">
          {pupils.map((p) => (
            <li key={p.id} className="flex items-center gap-2 text-sm">
              <Checkbox
                aria-label={`${p.first_name} ${p.last_name}`}
                checked={chosen.has(p.id)}
                disabled={running}
                onCheckedChange={(v) =>
                  setChosen((prev) => {
                    const next = new Set(prev);
                    if (v === true) next.add(p.id);
                    else next.delete(p.id);
                    return next;
                  })
                }
              />
              <span className="flex-1">
                {p.first_name} {p.last_name}
                <span className="text-muted-foreground"> · {p.nickname} · {needsLabel(p)}</span>
                {done.has(p.id) && <span className="text-muted-foreground"> · už má návrh</span>}
              </span>
              {status[p.id]?.state === "running" && <Loader2 className="h-4 w-4 animate-spin" aria-label="Připravuji" />}
              {status[p.id]?.state === "done" && <Check className="h-4 w-4" aria-label="Hotovo" />}
              {status[p.id]?.state === "error" && (
                <span className="text-xs text-destructive" title={status[p.id].error}>
                  Chyba
                </span>
              )}
            </li>
          ))}
        </ul>
        <label className="flex items-start gap-2 text-sm">
          <Checkbox checked={includeNotes} disabled={running} onCheckedChange={(v) => setIncludeNotes(v === true)} className="mt-0.5" />
          <span>
            Poslat AI i moje poznámky k žákům
            <span className="block text-xs text-muted-foreground">Jména v poznámkách se nahradí přezdívkami.</span>
          </span>
        </label>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={running}>
            {finished ? "Zavřít" : "Zrušit"}
          </Button>
          <Button variant="brand" onClick={run} disabled={running || chosen.size === 0}>
            {running ? <Loader2 className="animate-spin" /> : <Sparkles />}
            Navrhnout pro {chosen.size} {chosen.size === 1 ? "žáka" : "žáků"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function IndividualizationEditor({ item, lesson }: { item: Individualization; lesson: LessonDetail }) {
  const { toast } = useToast();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const save = useSaveIndividualization();
  const remove = useDeleteIndividualization();
  const [draft, setDraft] = useState(item);
  const [redoing, setRedoing] = useState(false);
  useEffect(() => setDraft(item), [item]);
  const byId = new Map(lesson.criteria.map((c, i) => [c.id, { c, i }]));
  const scale = getScale(lesson.criteria[0]?.level_scale);
  const warning = item.ai_draft?.goal_warning;

  const setCriterion = (i: number, patch: Partial<Individualization["criteria"][number]>) =>
    setDraft((d) => ({ ...d, criteria: d.criteria.map((c, j) => (j === i ? { ...c, ...patch } : c)) }));

  const persist = (approve: boolean) =>
    save.mutate(
      {
        id: item.id,
        lessonId: lesson.id,
        approve,
        goal_teacher: draft.goal_teacher,
        goal_pupil: draft.goal_pupil,
        criteria: draft.criteria,
        support_notes: draft.support_notes,
      },
      {
        onSuccess: () => toast({ title: approve ? "Individualizace schválena" : "Uloženo jako návrh" }),
        onError: (e) => toast({ title: "Nepodařilo se uložit", description: e.message, variant: "destructive" }),
      },
    );

  const redo = async () => {
    if (!user || !window.confirm("Nahradit tento návrh novým?")) return;
    setRedoing(true);
    try {
      await draftIndividualization(user.id, lesson.id, item.student_id, false);
      queryClient.invalidateQueries({ queryKey: ["individualizations", lesson.id] });
    } catch (e) {
      toast({ title: "Návrh se nepodařilo napsat", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    } finally {
      setRedoing(false);
    }
  };

  return (
    <details className="rounded-lg border p-3" open={!item.approved_at}>
      <summary className="flex cursor-pointer flex-wrap items-center gap-2">
        <span className="font-medium">
          {item.students?.first_name} {item.students?.last_name}
        </span>
        <span className="text-sm text-muted-foreground">
          {[...(item.students?.support_groups ?? []).map(supportGroupLabel), item.students?.gifted ? "nadaný žák" : ""].filter(Boolean).join(" · ")}
        </span>
        <Badge variant={item.approved_at ? "secondary" : "outline"} className="ml-auto">
          {item.approved_at ? "Schváleno" : "Návrh"}
        </Badge>
      </summary>

      <div className="mt-3 space-y-4 text-sm">
        {warning && <p className="rounded-lg bg-muted/60 px-3 py-2">Pozor: {warning}</p>}
        <div className="grid gap-2 sm:grid-cols-2">
          <div>
            <Label className="mb-1 block text-xs text-muted-foreground">Individuální cíl pro učitele (prázdné = společný cíl)</Label>
            <Textarea value={draft.goal_teacher} onChange={(e) => setDraft({ ...draft, goal_teacher: e.target.value })} className="min-h-[3rem]" />
          </div>
          <div>
            <Label className="mb-1 block text-xs text-muted-foreground">Individuální cíl pro žáka</Label>
            <Textarea value={draft.goal_pupil} onChange={(e) => setDraft({ ...draft, goal_pupil: e.target.value })} className="min-h-[3rem]" />
          </div>
        </div>

        <ol className="space-y-3">
          {draft.criteria.map((c, i) => {
            const original = byId.get(c.criterion_id);
            return (
              <li key={c.criterion_id} className="space-y-1.5">
                <p className="text-xs text-muted-foreground">
                  K{(original?.i ?? i) + 1} společně: {original?.c.teacher_text || original?.c.description}
                </p>
                <Input aria-label="Kritérium pro učitele" value={c.teacher_text} onChange={(e) => setCriterion(i, { teacher_text: e.target.value })} />
                <Input aria-label="Kritérium pro žáka" value={c.pupil_text} onChange={(e) => setCriterion(i, { pupil_text: e.target.value })} />
                <div className="space-y-1 pl-2">
                  {scale.levels.map((l) => (
                    <div key={l.code} className="flex items-center gap-2">
                      <LevelChip level={l.code} scale={scale.code} />
                      <Input
                        aria-label={`${l.label}, kritérium ${i + 1}`}
                        className="h-8 text-sm"
                        value={c.scale_texts?.[l.code] ?? ""}
                        onChange={(e) => setCriterion(i, { scale_texts: { ...c.scale_texts, [l.code]: e.target.value } })}
                      />
                    </div>
                  ))}
                </div>
                {c.reason && <p className="text-xs italic text-muted-foreground">Proč: {c.reason}</p>}
              </li>
            );
          })}
        </ol>

        <div>
          <Label className="mb-1 block text-xs text-muted-foreground">Poznámky pro vás k hodině</Label>
          <Textarea value={draft.support_notes} onChange={(e) => setDraft({ ...draft, support_notes: e.target.value })} className="min-h-[4rem]" />
        </div>

        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => persist(true)} disabled={save.isPending}>
            <Check />
            {item.approved_at ? "Uložit" : "Schválit"}
          </Button>
          {item.approved_at && (
            <Button size="sm" variant="outline" onClick={() => persist(false)} disabled={save.isPending}>
              Vrátit do návrhu
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={redo} disabled={redoing}>
            {redoing ? <Loader2 className="animate-spin" /> : <RotateCcw />}
            Navrhnout znovu
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => window.confirm("Smazat individualizaci? Žák uvidí společná kritéria.") && remove.mutate({ id: item.id, lessonId: lesson.id })}
          >
            <Trash2 />
            Smazat
          </Button>
        </div>
      </div>
    </details>
  );
}

/**
 * Individualizace (zadání v3 kap. 5.8): individual goal and criteria on a
 * click, only for pupils with support measures or giftedness in the lesson's
 * classes. The pupil's levels stay on the shared criteria; the individual
 * wording is what the pupil sees online (and later on prints).
 */
export function LessonIndividualizations({ lesson, classIds }: { lesson: LessonDetail; classIds: string[] }) {
  const { data: pupils = [] } = useEligiblePupils(classIds);
  const { data: items = [] } = useIndividualizations(lesson.id);
  const [open, setOpen] = useState(false);
  const ready = !!lesson.goal && lesson.criteria.length > 0;

  if (!ready) return <p className="text-sm text-muted-foreground">Individualizovat jde lekci, která má cíl a kritéria.</p>;
  if (classIds.length === 0) return <p className="text-sm text-muted-foreground">Nejdřív lekci přiřaďte třídě.</p>;

  return (
    <div className="space-y-3">
      {pupils.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Ve třídách lekce zatím nikdo nemá vyplněnou skupinu podpůrných opatření ani nadání. Vyplníte je v profilu žáka.
        </p>
      ) : (
        <Button variant="outline" onClick={() => setOpen(true)}>
          <UserRoundCog />
          Individualizovat
        </Button>
      )}
      {items.length > 0 && (
        <div className="space-y-2">
          {items.map((item) => (
            <IndividualizationEditor key={item.id} item={item} lesson={lesson} />
          ))}
        </div>
      )}
      <PickDialog lesson={lesson} pupils={pupils} done={new Set(items.map((i) => i.student_id))} open={open} onOpenChange={setOpen} />
    </div>
  );
}
