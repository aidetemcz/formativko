import { useProfile } from "@/hooks/useProfile";
import { useCallback, useEffect, useState } from "react";
import { groupByMonth } from "@/lib/lessons";
import { SCHOOL_MONTHS, gradeFromClassName, schoolMonthOf } from "@/constants/schoolYear";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertCircle, BookOpen, CheckCircle2, Loader2, Map as MapIcon, Pencil, Plus, RotateCcw, Sparkles } from "lucide-react";
import { setGenerationStatus, useGenerationStatus } from "@/lib/generationStore";
import { isRvpOutcome, lessonOutcomes } from "@/lib/outcomes";
import { DeleteLessonDialog } from "@/components/lesson/DeleteLessonDialog";
import { LessonRowActions } from "@/components/lesson/LessonRowActions";
import { PlanFilesBox } from "@/components/plan/PlanFilesBox";
import { EditPlanDialog } from "@/components/plan/EditPlanDialog";
import { DeletePlanDialog, ReusePlanDialog, type PlanRef } from "@/components/plan/PlanDialogs";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { ListSkeleton } from "@/components/shared/ListSkeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { planFilesOf, useCourse } from "@/hooks/useCourses";
import { saveLessonCriteria, saveLessonGoal, saveLessonRvp, useCreatePlanLesson, usePlanLessons } from "@/hooks/usePlanLessons";
import { detailsFromVariant } from "@/lib/taxonomy";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { invokeAi } from "@/lib/ai";
import { generateLessonContent, lessonRvpText, runQueue, type GenerationStatus } from "@/lib/lessonGeneration";
import { PlanImportDialog } from "@/components/lesson/PlanImportDialog";
import { GenerateLessonsDialog } from "@/components/lesson/GenerateLessonsDialog";
import { usePageTitle } from "@/hooks/usePageTitle";

import { subjectChipClasses } from "@/constants/subjectColors";

/** A print made from the plan's lessons (Doprovodné materiály). */
function MaterialCard({
  icon: Icon,
  title,
  text,
  to,
  action,
  disabled,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  text: string;
  to: string;
  action: string;
  disabled: boolean;
}) {
  return (
    <article className="flex flex-col gap-3 rounded-xl border p-5">
      <Icon className="h-7 w-7 text-brand-strong" aria-hidden="true" />
      <h3 className="font-medium">{title}</h3>
      <p className="flex-1 text-sm leading-relaxed text-muted-foreground">{text}</p>
      {disabled ? (
        <Button variant="outline" className="self-start" disabled>
          {action}
        </Button>
      ) : (
        <Button asChild variant="outline" className="self-start">
          <Link to={to} target="_blank">
            {action}
          </Link>
        </Button>
      )}
    </article>
  );
}

/** Where a lesson is in the generation queue, with a retry after an error. */
function GenerationBadge({
  state,
  onRetry,
}: {
  state?: { state: GenerationStatus; error?: string };
  onRetry: (e: React.MouseEvent) => void;
}) {
  if (!state) return null;
  if (state.state === "waiting") return <span className="shrink-0 text-xs text-muted-foreground">Čeká…</span>;
  if (state.state === "running")
    return (
      <span className="inline-flex shrink-0 items-center gap-1 text-xs text-brand-strong">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Připravuji
      </span>
    );
  if (state.state === "done")
    return (
      <span className="inline-flex shrink-0 items-center gap-1 text-xs text-brand-strong">
        <Sparkles className="h-3.5 w-3.5" />
        Hotovo
      </span>
    );
  return (
    <button
      type="button"
      onClick={onRetry}
      title={state.error}
      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-destructive/40 px-2 py-0.5 text-xs text-destructive hover:bg-destructive/10"
    >
      <AlertCircle className="h-3.5 w-3.5" />
      Chyba · zkusit znovu
      <RotateCcw className="h-3 w-3" />
    </button>
  );
}

/**
 * A thematic plan: its lessons month by month (zadání kap. 4.3). Lessons come
 * from the teacher by hand or from a plan she already has (Načíst plán); goals
 * and criteria are then generated one lesson at a time (Vygenerovat lekce).
 */
export default function PlanDetail() {
  const { courseId } = useParams<{ courseId: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { data: course } = useCourse(courseId);
  const { data: lessons = [], isLoading } = usePlanLessons(courseId);
  const createLesson = useCreatePlanLesson();
  usePageTitle(course?.name ?? "Plán");

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [month, setMonth] = useState<string>(schoolMonthOf(new Date()));
  const [hours, setHours] = useState("1");
  const [description, setDescription] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [reuse, setReuse] = useState<PlanRef | null>(null);
  const [remove, setRemove] = useState<PlanRef | null>(null);
  const [deletingLesson, setDeletingLesson] = useState<{ id: string; title: string } | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const { user } = useAuth();
  const { scale: teacherScale } = useProfile();
  const queryClient = useQueryClient();
  /** Generation status per lesson; lessons not in the map are idle. */
  // Kept outside the page, so spinners survive leaving the plan and coming back.
  const status = useGenerationStatus();
  const running = Object.values(status).some((s) => s.state === "waiting" || s.state === "running");

  // Closing the tab stops the queue; say so before it happens.
  useEffect(() => {
    if (!running) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [running]);

  const generateFor = useCallback(
    async (items: { id: string; title: string; description: string | null; rvp_outcome: string | null; class_id?: string | null }[]) => {
      if (!course || !user) return;
      const ctx = { subject: course.subjects?.name ?? "", grade: gradeFromClassName(course.classes), scale: teacherScale };
      await runQueue(
        items.map((l) => ({ ...l, description: l.description ?? "" })),
        (lesson) =>
          generateLessonContent(lesson, ctx, {
            invoke: invokeAi,
            saveGoal: (lessonId, goal) =>
              saveLessonGoal(user.id, {
                lesson: {
                  id: lessonId,
                  class_id: lesson.class_id ?? course.class_id ?? null,
                  subject_id: course.subject_id ?? null,
                  course_id: course.id,
                  courses: { id: course.id, name: course.name, classes: course.classes ?? null, subjects: course.subjects ?? null },
                },
                goalId: null,
                teacher: goal.teacher,
                pupil: goal.pupil,
                details: detailsFromVariant(goal),
              }),
            saveCriteria: (goalId, criteria) => saveLessonCriteria({ goalId, existingIds: [], criteria, levelScale: teacherScale }),
            saveRvp: saveLessonRvp,
          }).then(() => queryClient.invalidateQueries({ queryKey: ["plan_lessons", course.id] })),
        (id, state, error) => setGenerationStatus((prev) => ({ ...prev, [id]: { state, error } })),
      );
    },
    [course, user, queryClient, teacherScale],
  );
  const generate = useCallback(
    (ids: string[]) => {
      const byId = new Map(lessons.map((l) => [l.id, l]));
      return generateFor(ids.map((id) => byId.get(id)!).filter(Boolean));
    },
    [lessons, generateFor],
  );

  const create = async () => {
    if (!course || !title.trim()) return;
    const h = hours.trim() ? Number(hours.replace(",", ".")) : null;
    try {
      const lesson = await createLesson.mutateAsync({
        course,
        title: title.trim(),
        month,
        hours: h !== null && !Number.isNaN(h) ? h : null,
        description: description.trim(),
        position: lessons.length + 1,
      });
      setOpen(false);
      // A new lesson gets its goal, criterion, context ideas and RVP outcome
      // like lessons from a file (teacher's decision 18. 12. 2026); the row shows the progress.
      toast({ title: "Lekce přidána", description: "Tiny jí teď píše cíl, kritérium hodnocení a výstup z RVP. Hotovou otevřete kliknutím." });
      generateFor([{ id: lesson.id, title: title.trim(), description: description.trim(), rvp_outcome: null, class_id: course.class_id ?? null }]);
    } catch (e) {
      toast({ title: "Lekci se nepodařilo vytvořit", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  const newLesson = (
    <Button
      onClick={() => {
        setTitle("");
        setDescription("");
        setOpen(true);
      }}
    >
      <Plus />
      Nová lekce
    </Button>
  );

  const subject = course?.subjects;
  const groups = groupByMonth(lessons);
  const withoutGoal = lessons.filter((l) => !l.goalTitle && status[l.id]?.state !== "done");
  // Lessons with a goal but no RVP outcome (from before outcomes were picked with the goal).
  const withoutRvp = lessons.filter((l) => l.goalTitle && !isRvpOutcome(l.rvp_outcome) && status[l.id]?.state !== "done");
  const fillRvp = async () => {
    if (!course) return;
    const subject = course.subjects?.name ?? "";
    const grade = gradeFromClassName(course.classes);
    await runQueue(
      withoutRvp,
      async (l) => {
        const { data, error } = await invokeAi<{ rvpOutcome?: string }>("formulate-goal", {
          body: { mode: "rvp", lesson: lessonRvpText({ ...l, svp_outcome: lessonOutcomes(l).svp }), subject, grade },
        });
        if (error) throw error;
        if (!data?.rvpOutcome) throw new Error("V RVP se k lekci nenašel výstup.");
        await saveLessonRvp(l.id, data.rvpOutcome, l.rvp_outcome);
        queryClient.invalidateQueries({ queryKey: ["plan_lessons", course.id] });
      },
      (id, state, error) => setGenerationStatus((prev) => ({ ...prev, [id]: { state, error } })),
    );
  };

  const files = course ? planFilesOf(course) : [];
  const printQuery = new URLSearchParams();
  if (course?.class_id) printQuery.set("trida", course.class_id);
  if (course?.subject_id) printQuery.set("predmet", course.subject_id);

  return (
    <AppLayout>
      <div className="mx-auto max-w-5xl space-y-10 pb-12">
        <PageHeader
          breadcrumbs={[
            { label: "Tematické plány", href: "/plany" },
            { label: course?.name ?? "…" },
          ]}
          title={
            <span className="inline-flex items-center gap-3">
              {course?.name ?? "Plán"}
              {course && (
                <Button variant="outline" size="icon" aria-label="Upravit plán" title="Upravit plán" onClick={() => setEditOpen(true)}>
                  <Pencil />
                </Button>
              )}
            </span>
          }
          help="Tematický plán třídy: soubory, ze kterých vychází, jeho lekce po měsících a materiály pro žáky. Každá lekce má jeden výukový cíl a jedno kritérium hodnocení ve verzi pro učitele i pro žáky."
          description={
            <span className="inline-flex flex-wrap items-center gap-1.5">
              {subject && (
                <Badge variant="plain" className={subjectChipClasses(subject.name)}>
                  {subject.name}
                </Badge>
              )}
              {course?.classes?.name && <Badge variant="outline">{course.classes.name}</Badge>}
            </span>
          }
        />

        {course && <PlanFilesBox courseId={course.id} files={files} />}

        <section className="space-y-5 rounded-2xl border bg-card p-6 md:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-xl font-medium">Lekce</h2>
              <p className="text-sm text-muted-foreground">
                {lessons.length === 0
                  ? "Plán zatím nemá lekce."
                  : `${lessons.length} ${lessons.length === 1 ? "lekce" : lessons.length < 5 ? "lekce" : "lekcí"} · ${lessons.filter((l) => l.taught).length} probraných${withoutGoal.length ? ` · ${withoutGoal.length} bez cíle` : ""}`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {withoutGoal.length > 0 && (
                <Button variant="outline" onClick={() => setGenerateOpen(true)} disabled={running}>
                  {running ? <Loader2 className="animate-spin" /> : <Sparkles />}
                  {running ? "Doplňuji cíle…" : "Doplnit cíle a kritéria"}
                </Button>
              )}
              {withoutRvp.length > 0 && (
                <Button variant="outline" onClick={fillRvp} disabled={running}>
                  {running ? <Loader2 className="animate-spin" /> : <Sparkles />}
                  Doplnit výstupy z RVP
                </Button>
              )}
              <Button variant="outline" onClick={() => setImportOpen(true)}>
                <Sparkles />
                Vygenerovat lekce ze souboru
              </Button>
              {newLesson}
            </div>
          </div>

          {isLoading ? (
            <ListSkeleton variant="row" />
          ) : lessons.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Vygenerujte lekce ze souboru s plánem (nebo z vloženého textu), nebo přidejte první lekci ručně.
            </p>
          ) : (
            <div className="space-y-6">
              {groups.map((g) => (
                <div key={g.month} className="space-y-2">
                  <h3 className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">{g.month}</h3>
                  <div className="space-y-2">
                    {g.lessons.map((l) => (
                      <Link
                        key={l.id}
                        to={`/lekce/${l.id}?trida=${l.class_id}`}
                        className="flex items-center gap-3 rounded-xl border border-border/60 px-4 py-3 transition-colors hover:border-foreground/50"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-medium">{l.title}</p>
                          <p className="truncate text-sm text-muted-foreground">
                            {l.goalTitle ?? <span className="italic">Zatím bez cíle</span>}
                          </p>
                        </div>
                        <GenerationBadge
                          state={status[l.id]}
                          onRetry={(e) => {
                            e.preventDefault();
                            generate([l.id]);
                          }}
                        />
                        {l.hours != null && <span className="shrink-0 text-xs text-muted-foreground">{l.hours} h</span>}
                        {l.taught ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-primary/60 px-2.5 py-0.5 text-xs text-primary">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Probráno
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground">Naplánováno</span>
                        )}
                        <LessonRowActions lesson={l} onDelete={() => setDeletingLesson({ id: l.id, title: l.title })} />
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-5 rounded-2xl border bg-card p-6 md:p-8">
          <div className="space-y-1">
            <h2 className="text-xl font-medium">Doprovodné materiály</h2>
            <p className="text-sm text-muted-foreground">
              {lessons.length === 0 ? "Vytvoříte je, jakmile plán bude mít lekce." : "Vzniknou z lekcí plánu, s přezdívkami a QR kódy žáků."}
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <MaterialCard
              icon={BookOpen}
              title="Kniha pokroku"
              text="Sešit pro každého žáka: cíle lekcí, škála a místo na sebehodnocení."
              to={`/tisk/kniha?${printQuery}`}
              action="Vytvořit knihu pokroku"
              disabled={lessons.length === 0}
            />
            <MaterialCard
              icon={MapIcon}
              title="Mapa učebního pokroku"
              text="Ostrůvky lekcí na A3 nebo na projektor. Probrané ostrůvky se zvýrazní."
              to={`/tisk/ostrovky?${printQuery}`}
              action="Vytvořit mapu"
              disabled={lessons.length === 0}
            />
          </div>
        </section>
      </div>

      {course && (
        <EditPlanDialog
          course={course}
          open={editOpen}
          onOpenChange={setEditOpen}
          onDuplicate={() => {
            setEditOpen(false);
            setReuse({ id: course.id, name: course.name, subject: subject?.name, classId: course.class_id });
          }}
          onDelete={() => {
            setEditOpen(false);
            setRemove({ id: course.id, name: course.name });
          }}
        />
      )}
      <ReusePlanDialog plan={reuse} onOpenChange={(o) => !o && setReuse(null)} />
      <DeletePlanDialog plan={remove} onOpenChange={(o) => !o && setRemove(null)} onDeleted={() => navigate("/plany")} />
      {course && (
        <PlanImportDialog
          open={importOpen}
          onOpenChange={setImportOpen}
          course={course}
          startPosition={lessons.length + 1}
          storedFiles={files}
          // Goals, criteria and three ideas for the learning context come with the lessons (teacher's decision 18. 12. 2026).
          onImported={(added) => generateFor(added)}
        />
      )}
      <GenerateLessonsDialog open={generateOpen} onOpenChange={setGenerateOpen} lessons={withoutGoal} onConfirm={generate} />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nová lekce</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor="new-lesson-title">Název</Label>
              <Input id="new-lesson-title" className="mt-1.5" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Měsíc</Label>
                <Select value={month} onValueChange={setMonth}>
                  <SelectTrigger className="mt-1.5">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SCHOOL_MONTHS.map((m) => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="new-lesson-hours">Dotace (hodin)</Label>
                <Input id="new-lesson-hours" inputMode="decimal" className="mt-1.5" value={hours} onChange={(e) => setHours(e.target.value)} />
              </div>
            </div>
            <div>
              <Label htmlFor="new-lesson-description">Popis (nepovinné)</Label>
              <Textarea
                id="new-lesson-description"
                className="mt-1.5 min-h-[70px]"
                placeholder="Co se v lekci bude dít. Z popisu pak AI navrhne cíl."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Zrušit
            </Button>
            <Button onClick={create} disabled={!title.trim() || createLesson.isPending}>
              {createLesson.isPending && <Loader2 className="animate-spin" />}
              Vytvořit lekci
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <DeleteLessonDialog lesson={deletingLesson} onOpenChange={(open) => !open && setDeletingLesson(null)} />
    </AppLayout>
  );
}
