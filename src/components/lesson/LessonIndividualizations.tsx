import { useEffect, useState } from "react";
import { Check, Loader2, RotateCcw, Sparkles, Trash2 } from "lucide-react";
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
  useSaveTeacherNote,
  useClassSize,
  hasDraft,
  type EligiblePupil,
  type Individualization,
} from "@/hooks/useIndividualizations";
import type { LessonDetail } from "@/hooks/usePlanLessons";
import { useQueryClient } from "@tanstack/react-query";
import { getScale } from "@/constants/scales";
import { TASK_APPROACHES, needsTag } from "@/constants/supportNeeds";
import { runQueue, type GenerationStatus } from "@/lib/lessonGeneration";

function needsLabel(p: Pick<EligiblePupil, "task_approach" | "needs_text">) {
  return [needsTag(p), p.needs_text?.trim() ? "potřeby" : ""].filter(Boolean).join(" · ");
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
            Pro žáky, kteří potřebují větší podporu, vítají náročnější zadání nebo mají v profilu potřeby, navrhne Tiny upravená kritéria, znění škály a poznámky k hodině. AI uvidí
            jen přezdívku a potřeby z profilu (bez diagnóz).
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

  const body = (
    <div className="space-y-4 text-sm">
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
  );
  return body;
}

function initials(p: Pick<EligiblePupil, "first_name" | "last_name">) {
  return `${p.first_name?.[0] ?? ""}${p.last_name?.[0] ?? ""}`.toUpperCase();
}

function needBadges(p: Pick<EligiblePupil, "task_approach" | "needs_text">) {
  const choice = needsTag(p) ? TASK_APPROACHES.find((a) => a.code === p.task_approach)?.label : "";
  return choice ? [choice] : [];
}

function NoteField({ lessonId, pupil, saved }: { lessonId: string; pupil: EligiblePupil; saved: string }) {
  const { toast } = useToast();
  const save = useSaveTeacherNote();
  const [value, setValue] = useState(saved);
  useEffect(() => setValue(saved), [saved]);
  const persist = () => {
    if (value.trim() === saved.trim()) return;
    save.mutate(
      { lessonId, studentId: pupil.id, note: value },
      { onError: (e) => toast({ title: "Poznámku se nepodařilo uložit", description: e.message, variant: "destructive" }) },
    );
  };
  return (
    <div className="space-y-1">
      <Label htmlFor={`note-${pupil.id}`} className="text-xs text-muted-foreground">
        Vaše poznámka {save.isSuccess && value.trim() === saved.trim() && <span>· uloženo</span>}
      </Label>
      <Input
        id={`note-${pupil.id}`}
        value={value}
        placeholder="Např. pracuje nejlépe ve dvojici"
        onChange={(e) => setValue(e.target.value)}
        onBlur={persist}
        onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
      />
    </div>
  );
}

function PupilRow({ pupil, item, lesson }: { pupil: EligiblePupil; item: Individualization | undefined; lesson: LessonDetail }) {
  const [open, setOpen] = useState(false);
  const drafted = !!item && hasDraft(item);
  return (
    <li className="space-y-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-[12rem] flex-1 items-center gap-3">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-partial text-sm font-semibold text-partial-foreground">
            {initials(pupil)}
          </span>
          <div className="space-y-1">
            <p className="font-medium">
              {pupil.first_name} {pupil.last_name}
            </p>
            <div className="flex flex-wrap gap-1">
              {needBadges(pupil).map((n) => (
                <Badge key={n} variant="secondary" className="bg-brand-soft font-normal text-brand-strong">
                  {n}
                </Badge>
              ))}
            </div>
            {pupil.needs_text?.trim() && <p className="line-clamp-2 text-sm text-muted-foreground">{pupil.needs_text}</p>}
          </div>
        </div>
        <div className="min-w-[16rem] flex-[2] space-y-3">
          {drafted ? (
            <div className="space-y-1 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={item!.approved_at ? "secondary" : "outline"}>{item!.approved_at ? "Úprava schválena" : "Návrh úpravy"}</Badge>
                <Button size="sm" variant="ghost" className="h-8" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
                  {open ? "Zavřít" : item!.approved_at ? "Upravit" : "Zkontrolovat a schválit"}
                </Button>
              </div>
              {item!.support_notes && <p className="line-clamp-3 whitespace-pre-line text-muted-foreground">{item!.support_notes}</p>}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Zatím bez úpravy. Návrh vyjde z potřeb v profilu žáka a z vaší poznámky.
            </p>
          )}
          <NoteField lessonId={lesson.id} pupil={pupil} saved={item?.teacher_note ?? ""} />
        </div>
      </div>
      {drafted && open && (
        <div className="border-t pt-3">
          <IndividualizationEditor item={item!} lesson={lesson} />
        </div>
      )}
    </li>
  );
}

/**
 * Individualizace (zadání v3 kap. 5.8) for the class picked on the lesson
 * page: pupils who need more support, welcome a challenge or have needs written down,
 * the teacher's own note for this lesson, and the drafts on a click. The
 * pupil's levels stay on the shared criteria; only approved wording reaches
 * the pupil (online and on prints).
 */
export function LessonClassPupils({ lesson, classId }: { lesson: LessonDetail; classId: string }) {
  const { data: pupils = [], isLoading } = useEligiblePupils([classId]);
  const { data: items = [] } = useIndividualizations(lesson.id);
  const { data: size } = useClassSize(classId);
  const [open, setOpen] = useState(false);
  const ready = !!lesson.goal && lesson.criteria.length > 0;
  const byPupil = new Map(items.map((i) => [i.student_id, i]));
  const drafted = new Set(items.filter(hasDraft).map((i) => i.student_id));
  // The count needs every pupil of the class; without it the line stays out.
  const known = size != null && size >= pupils.length;
  const others = known ? size - pupils.length : null;
  const toDraft = pupils.filter((p) => !drafted.has(p.id)).length;

  if (isLoading) return null;
  if (pupils.length === 0) {
    return (
      <p className="rounded-xl border border-dashed p-5 text-center text-sm text-muted-foreground">
        V této třídě zatím nikdo nemá v profilu podpůrná opatření ani nadání. Vyplníte je v profilu žáka.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium">Žáci s úpravou v této lekci</p>
        <p className="text-sm text-muted-foreground">
          {pupils.length}
          {known ? ` z ${size}` : ""} {pupils.length === 1 ? "žák" : "žáků"} · podle profilu žáka
        </p>
      </div>
      <ul className="space-y-3">
        {pupils.map((p) => (
          <PupilRow key={p.id} pupil={p} item={byPupil.get(p.id)} lesson={lesson} />
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {others ? `Dalších ${others} ${others === 1 ? "žák pracuje" : "žáků pracuje"} podle společného zadání.` : ""}
          {!ready && " Úpravy navrhne Tiny, až bude mít lekce cíl a kritérium."}
        </p>
        <Button variant="brand" onClick={() => setOpen(true)} disabled={!ready}>
          <Sparkles />
          {toDraft > 0 ? `Navrhnout úpravy pro ${toDraft} ${toDraft === 1 ? "žáka" : "žáků"}` : "Navrhnout úpravy znovu"}
        </Button>
      </div>
      {ready && <PickDialog lesson={lesson} pupils={pupils} done={drafted} open={open} onOpenChange={setOpen} />}
    </div>
  );
}
