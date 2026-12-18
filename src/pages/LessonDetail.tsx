import { useState, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Camera, CheckCircle2, ClipboardList, Copy, Plus, QrCode, ScanLine, Ticket, Trash2, Upload, Users, X, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AssignClassDialog } from "@/components/library/AssignClassDialog";
import {
  useActiveLessonClass,
  useCopyLesson,
  useRemoveLessonFromClass,
  useSetLessonClassStatus,
} from "@/hooks/useLessonLibrary";
import { sharedClassesSentence } from "@/lib/library";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { ListSkeleton } from "@/components/shared/ListSkeleton";
import { Button } from "@/components/ui/button";
import { GoalEditor } from "@/components/lesson/GoalEditor";
import { CriteriaEditor } from "@/components/lesson/CriteriaEditor";
import { LessonFlowCard } from "@/components/lesson/LessonFlowCard";
import { LessonClassPupils } from "@/components/lesson/LessonIndividualizations";
import { LessonFold, LessonSection } from "@/components/lesson/LessonSection";
import { FLOW_MODEL_LABELS, flowFromMaterials } from "@/lib/lessonFlow";
import { gradeFromClassName } from "@/constants/schoolYear";
import { LessonConcepts, MAP_SUBJECT } from "@/components/lesson/LessonConcepts";
import { LessonInfoEditor } from "@/components/lesson/LessonInfoEditor";
import { LessonLevelsOverview } from "@/components/lesson/LessonLevelsOverview";
import { LessonExitTickets } from "@/components/lesson/LessonExitTickets";
import { LessonHistory } from "@/components/lesson/LessonHistory";
import { PaperUploadDialog } from "@/components/paper/PaperUploadDialog";
import { QrDialog } from "@/components/lesson/QrDialog";
import { useToast } from "@/hooks/use-toast";
import { useDeleteLesson, useLessonDetail } from "@/hooks/usePlanLessons";
import { usePageTitle } from "@/hooks/usePageTitle";

/** One of the three things to make for the lesson: icon, name, one line and its button. */
function MakeCard({ icon: Icon, title, text, children }: { icon: LucideIcon; title: string; text: string; children: ReactNode }) {
  return (
    <article className="flex flex-col gap-3">
      <Icon className="h-7 w-7 text-brand-strong" aria-hidden="true" />
      <h3 className="font-semibold">{title}</h3>
      <p className="flex-1 text-sm leading-relaxed text-muted-foreground">{text}</p>
      {children}
    </article>
  );
}

/**
 * Lesson detail (zadání kap. 4.3): description and hours, the one goal, three
 * criteria for the teacher and the pupil with their J/Č/T/Ú scales, what to
 * take into the lesson, and who is where on its criteria.
 */
export default function LessonDetail() {
  const { lessonId } = useParams<{ lessonId: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const { data: lesson, isLoading } = useLessonDetail(lessonId);
  const { placements, active } = useActiveLessonClass(lessonId, params.get("trida"));
  const setStatus = useSetLessonClassStatus();
  const copy = useCopyLesson();
  const removeFromClass = useRemoveLessonFromClass();
  const remove = useDeleteLesson();
  const [qrOpen, setQrOpen] = useState(false);
  const [paperOpen, setPaperOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [photoQrOpen, setPhotoQrOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  usePageTitle(lesson?.title ?? "Lekce");

  if (isLoading || !lesson) {
    return (
      <AppLayout>
        <div className="mx-auto max-w-5xl">
          <ListSkeleton count={3} />
        </div>
      </AppLayout>
    );
  }

  const subject = lesson.courses?.subjects ?? null;
  // The plan of the class we are looking at (each class has its own).
  const plan = active?.courses ?? null;
  const classId = active?.class_id ?? null;
  const classQuery = classId ? `?trida=${classId}` : "";
  const done = active?.status === "taught";
  const ready = !!lesson.goal && lesson.criteria.length > 0;
  const shared = sharedClassesSentence(placements.map((p) => p.classes?.name ?? ""));
  const fail = (title: string) => (e: Error) => toast({ title, description: e.message, variant: "destructive" });

  const pickClass = (id: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("trida", id);
        return next;
      },
      { replace: true },
    );

  const toggleDone = () =>
    active &&
    setStatus.mutate(
      { lessonId: lesson.id, classId: active.class_id, status: done ? "planned" : "taught" },
      { onError: fail("Nepodařilo se uložit") },
    );

  const separateCopy = async () => {
    if (!active) return;
    if (
      !window.confirm(
        `Vytvořit pro ${active.classes?.name} samostatnou kopii lekce? Úrovně, propustky a důkazy žáků této třídy přejdou do kopie a další úpravy se už ostatních tříd nedotknou.`,
      )
    )
      return;
    copy.mutate(
      { lessonId: lesson.id, classId: active.class_id },
      {
        onSuccess: (id) => {
          toast({ title: `${active.classes?.name} má teď vlastní kopii lekce` });
          navigate(`/lekce/${id}?trida=${active.class_id}`);
        },
        onError: fail("Kopii se nepodařilo vytvořit"),
      },
    );
  };

  const takeOutOfClass = () => {
    if (!active || !window.confirm(`Odebrat lekci z třídy ${active.classes?.name}? V knihovně i v ostatních třídách zůstane.`)) return;
    removeFromClass.mutate(
      { lessonId: lesson.id, classId: active.class_id },
      { onSuccess: () => setParams({}, { replace: true }), onError: fail("Nepodařilo se odebrat") },
    );
  };

  const deleteLesson = async () => {
    const where = placements.length > 1 ? ` Zmizí ze všech tříd (${placements.map((p) => p.classes?.name).join(", ")}).` : "";
    if (!window.confirm(`Smazat lekci i s jejím cílem a kritérii?${where}`)) return;
    await remove.mutateAsync(lesson.id);
    navigate(plan ? `/plany/${plan.id}` : "/lekce");
  };

  const flow = flowFromMaterials(lesson.materials);
  const grade = gradeFromClassName(active?.classes?.name ?? lesson.courses?.classes?.name);
  const chips = [
    subject?.name,
    grade,
    flow ? `${flow.minutes} minut` : lesson.hours != null ? `${lesson.hours} h` : null,
    flow ? FLOW_MODEL_LABELS[flow.model] : null,
    lesson.month,
  ].filter(Boolean) as string[];
  const canPrint = ready && !!classId;
  const needs = !ready ? "Nejdřív doplňte cíl a kritérium (nahoře na stránce)." : !classId ? "Nejdřív přiřaďte lekci třídě (níže v části Třída a žáci)." : null;
  const printLink = (path: string) => (canPrint ? `/lekce/${lesson.id}/tisk/${path}${classQuery}` : "#");

  return (
    <AppLayout>
      <div className="mx-auto max-w-5xl">
        <PageHeader
          breadcrumbs={[
            { label: "Lekce", href: "/lekce" },
            ...(subject ? [{ label: subject.name, href: `/predmety/${subject.id}` }] : []),
            ...(plan ? [{ label: plan.name, href: `/plany/${plan.id}` }] : []),
            { label: lesson.title },
          ]}
          title={lesson.title}
          help="Nahoře je cíl a kritérium hodnocení, pod nimi průběh hodiny a co si do hodiny vygenerovat: arch, propustky a QR. Dole lekci přiřadíte třídě, uvidíte žáky, kteří potřebují větší podporu nebo vítají náročnější zadání, a necháte Tinyho navrhnout úpravy."
          actions={
            active ? (
              <Button variant={done ? "secondary" : "outline"} onClick={toggleDone} disabled={setStatus.isPending}>
                <CheckCircle2 />
                {done ? `Probráno v ${active.classes?.name}` : `Označit jako probrané v ${active.classes?.name}`}
              </Button>
            ) : undefined
          }
        />
        <div className="-mt-2 mb-12 space-y-4">
          {lesson.goal && <p className="max-w-3xl text-lg leading-relaxed">{lesson.goal.pupil_text || lesson.goal.title}</p>}
          {chips.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {chips.map((c) => (
                <Badge key={c} variant="secondary" className="rounded-full px-3 py-1 font-normal">
                  {c}
                </Badge>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-12">
          <LessonSection id="cil" title="Cíl a kritérium hodnocení" hint="Pro učitele i pro žáky, s úrovní Nové taxonomie a škálou." plain>
            <div className="space-y-12">
              <GoalEditor lesson={lesson} />
              <div className="space-y-5 border-t pt-10">
                <h3 className="font-semibold">Kritérium hodnocení</h3>
                <CriteriaEditor lesson={lesson} />
              </div>
              {(MAP_SUBJECT.test(lesson.courses?.subjects?.name ?? "") || (lesson.concept_ids?.length ?? 0) > 0) && (
                <div className="space-y-5 border-t pt-10">
                  <h3 className="font-semibold">Koncepty z mapy</h3>
                  <LessonConcepts lesson={lesson} />
                </div>
              )}
            </div>
          </LessonSection>

          <LessonSection id="prubeh" title="Průběh hodiny">
            <LessonFlowCard lesson={lesson} />
          </LessonSection>

          <LessonSection
            id="vygenerovat"
            title="Vygenerovat do hodiny"
            hint={needs ?? `Pro třídu ${active?.classes?.name}, s přezdívkami a QR kódy žáků.`}
          >
            <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(14rem,1fr))]">
              <MakeCard icon={ClipboardList} title="Záznamový arch" text="Tabulka žáků se škálou pro zápis během hodiny.">
                <Button asChild variant="outline" className="self-start">
                  <Link to={printLink("arch")} target="_blank" aria-disabled={!canPrint} className={!canPrint ? "pointer-events-none opacity-50" : undefined}>
                    Vytisknout arch
                  </Link>
                </Button>
              </MakeCard>
              <MakeCard icon={Ticket} title="Propustky" text="Papírové propustky s přezdívkou a QR, i upravené verze pro žáky s úpravou.">
                <Button asChild variant="outline" className="self-start">
                  <Link to={printLink("propustky")} target="_blank" aria-disabled={!canPrint} className={!canPrint ? "pointer-events-none opacity-50" : undefined}>
                    Vytisknout propustky
                  </Link>
                </Button>
              </MakeCard>
              <MakeCard icon={QrCode} title="Sebehodnoticí škála (QR)" text="Žáci naskenují QR a ohodnotí se na mobilu. Výsledky přijdou sem.">
                <Button variant="outline" className="self-start" disabled={!canPrint} onClick={() => setQrOpen(true)}>
                  Ukázat QR
                </Button>
              </MakeCard>
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t pt-4">
              <span className="mr-1 text-sm text-muted-foreground">V hodině a po ní:</span>
              <Button asChild size="sm" variant="ghost">
                <Link to={`/lekce/${lesson.id}/zaznam${classQuery}`}>
                  <Users />
                  Zaznamenat důkazy
                </Link>
              </Button>
              <Button size="sm" variant="ghost" disabled={!ready} onClick={() => setPaperOpen(true)}>
                <Upload />
                Nahrát vyplněné propustky
              </Button>
              <Button size="sm" variant="ghost" disabled={!classId} onClick={() => setPhotoQrOpen(true)}>
                <Camera />
                QR na fotky prací
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setScanOpen(true)}>
                <ScanLine />
                Nahrát sken práce
              </Button>
            </div>
          </LessonSection>

          <LessonSection
            id="trida"
            title="Třída a žáci"
            hint={placements.length === 0 ? "Vyberte třídu. Ukážou se žáci a návrhy úprav podle jejich profilu." : shared || undefined}
          >
            <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Třída">
              {placements.map((p) => (
                <Button
                  key={p.class_id}
                  role="radio"
                  aria-checked={p.class_id === classId}
                  variant={p.class_id === classId ? "default" : "outline"}
                  onClick={() => pickClass(p.class_id)}
                >
                  {p.classes?.name}
                  {p.status === "taught" && (
                    <Badge variant="secondary" className="ml-1 bg-ready px-1.5 text-ready-foreground">
                      probráno
                    </Badge>
                  )}
                </Button>
              ))}
              <Button variant={placements.length === 0 ? "default" : "ghost"} onClick={() => setAssignOpen(true)}>
                <Plus />
                {placements.length === 0 ? "Přiřadit třídě" : "Další třída"}
              </Button>
            </div>
            {classId ? (
              <LessonClassPupils lesson={lesson} classId={classId} />
            ) : (
              <p className="rounded-xl border border-dashed p-5 text-center text-sm text-muted-foreground">Lekce zatím není v žádné třídě.</p>
            )}
            {placements.length > 1 && active && (
              <div className="flex flex-wrap gap-2 border-t pt-3">
                <Button size="sm" variant="ghost" onClick={separateCopy} disabled={copy.isPending}>
                  <Copy />
                  Samostatná kopie pro {active.classes?.name}
                </Button>
                <Button size="sm" variant="ghost" onClick={takeOutOfClass} disabled={removeFromClass.isPending}>
                  <X />
                  Odebrat z {active.classes?.name}
                </Button>
              </div>
            )}
          </LessonSection>

          {classId && (
            <LessonFold title="Kdo je kde" hint={`Úrovně žáků ${active?.classes?.name ?? ""} u kritéria`}>
              <LessonLevelsOverview lesson={lesson} classId={classId} />
            </LessonFold>
          )}
          <LessonFold title="Vyplněné propustky" hint="Co žáci napsali a jak se ohodnotili">
            <LessonExitTickets lessonId={lesson.id} criteria={lesson.criteria} />
          </LessonFold>
          <LessonFold title="O lekci" hint="Název, popis, téma, výstup RVP a učebnice">
            <LessonInfoEditor lesson={lesson} />
          </LessonFold>
          <LessonFold title="Historie změn">
            <LessonHistory lessonId={lesson.id} />
          </LessonFold>

          <div className="flex justify-end">
            <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={deleteLesson}>
              <Trash2 />
              Smazat lekci
            </Button>
          </div>
        </div>
      </div>
      {photoQrOpen && (
        <QrDialog lessonId={lesson.id} classId={classId} title={lesson.title} photosOnly onClose={() => setPhotoQrOpen(false)} />
      )}
      {qrOpen && (
        <QrDialog lessonId={lesson.id} classId={classId} title={lesson.goal?.pupil_text || lesson.title} onClose={() => setQrOpen(false)} />
      )}
      <PaperUploadDialog open={scanOpen} onOpenChange={setScanOpen} mode="sken" lesson={lesson} classId={classId} />
      {ready && (
        <PaperUploadDialog open={paperOpen} onOpenChange={setPaperOpen} mode="papir" lesson={lesson} classId={classId} />
      )}
      <AssignClassDialog
        lessonId={lesson.id}
        lessonTitle={lesson.title}
        usedIn={placements.map((p) => p.class_id)}
        open={assignOpen}
        onOpenChange={setAssignOpen}
      />
    </AppLayout>
  );
}
