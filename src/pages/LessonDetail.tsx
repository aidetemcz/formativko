import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Camera, CheckCircle2, ClipboardList, Copy, FileText, Plus, QrCode, ScanLine, Trash2, Upload, Users, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AssignClassDialog } from "@/components/library/AssignClassDialog";
import {
  useActiveLessonClass,
  useCopyLesson,
  useRemoveLessonFromClass,
  useSetLessonClassStatus,
} from "@/hooks/useLessonLibrary";
import { sharedClassesSentence } from "@/lib/library";
import { cn } from "@/lib/utils";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { ListSkeleton } from "@/components/shared/ListSkeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GoalEditor } from "@/components/lesson/GoalEditor";
import { CriteriaEditor } from "@/components/lesson/CriteriaEditor";
import { LessonFlowCard } from "@/components/lesson/LessonFlowCard";
import { LessonIndividualizations } from "@/components/lesson/LessonIndividualizations";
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
        <div className="mx-auto max-w-4xl pt-6">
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

  return (
    <AppLayout>
      <div className="mx-auto max-w-4xl">
        <PageHeader
          breadcrumbs={[
            { label: "Lekce", href: "/lekce" },
            ...(subject ? [{ label: subject.name, href: `/predmety/${subject.id}` }] : []),
            ...(plan ? [{ label: plan.name, href: `/plany/${plan.id}` }] : []),
            { label: lesson.title },
          ]}
          title={lesson.title}
          help="Jedna lekce: cíl podle Nové taxonomie, tři kritéria pro učitele i pro žáky se škálou, průběh hodiny a individualizace pro žáky s podpůrnými opatřeními. Odtud tisknete propustky a arch, spouštíte QR pro žáky a nahráváte vyplněné papíry."
          actions={
            active ? (
              <Button variant={done ? "secondary" : "outline"} onClick={toggleDone} disabled={setStatus.isPending}>
                <CheckCircle2 />
                {done ? `Probráno v ${active.classes?.name}` : `Označit jako probrané v ${active.classes?.name}`}
              </Button>
            ) : undefined
          }
          description={[lesson.month, lesson.hours != null ? `${lesson.hours} h` : null, active?.classes?.name]
            .filter(Boolean)
            .join(" · ")}
        />

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Třídy</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {placements.length === 0 ? (
                <p className="text-sm text-muted-foreground">Lekce je zatím jen v knihovně. Přiřaďte ji třídě, ve které ji budete učit.</p>
              ) : (
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Třída">
                  {placements.map((p) => (
                    <Button
                      key={p.class_id}
                      size="sm"
                      role="radio"
                      aria-checked={p.class_id === classId}
                      variant={p.class_id === classId ? "default" : "outline"}
                      onClick={() => pickClass(p.class_id)}
                    >
                      {p.classes?.name}
                      {p.status === "taught" && (
                        <Badge variant="secondary" className={cn("ml-1 px-1.5", "bg-ready text-ready-foreground")}>
                          probráno
                        </Badge>
                      )}
                    </Button>
                  ))}
                </div>
              )}
              {shared && (
                <p className="text-sm text-muted-foreground">
                  {shared}. Úpravy cíle a kritérií se projeví ve všech; „probráno“, QR a úrovně žáků má každá třída své.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setAssignOpen(true)}>
                  <Plus />
                  Přiřadit třídě
                </Button>
                {placements.length > 1 && active && (
                  <Button size="sm" variant="outline" onClick={separateCopy} disabled={copy.isPending}>
                    <Copy />
                    Udělat samostatnou kopii pro tuto třídu
                  </Button>
                )}
                {placements.length > 1 && active && (
                  <Button size="sm" variant="ghost" onClick={takeOutOfClass} disabled={removeFromClass.isPending}>
                    <X />
                    Odebrat z {active.classes?.name}
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>O lekci</CardTitle>
            </CardHeader>
            <CardContent>
              <LessonInfoEditor lesson={lesson} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Výukový cíl</CardTitle>
            </CardHeader>
            <CardContent>
              <GoalEditor lesson={lesson} />
            </CardContent>
          </Card>

          {(MAP_SUBJECT.test(lesson.courses?.subjects?.name ?? "") || (lesson.concept_ids?.length ?? 0) > 0) && (
            <Card>
              <CardHeader>
                <CardTitle>Koncepty z mapy</CardTitle>
              </CardHeader>
              <CardContent>
                <LessonConcepts lesson={lesson} />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Kritéria hodnocení</CardTitle>
            </CardHeader>
            <CardContent>
              <CriteriaEditor lesson={lesson} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Individualizace</CardTitle>
            </CardHeader>
            <CardContent>
              <LessonIndividualizations lesson={lesson} classIds={placements.map((p) => p.class_id)} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Průběh hodiny</CardTitle>
            </CardHeader>
            <CardContent>
              <LessonFlowCard lesson={lesson} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Do hodiny</CardTitle>
            </CardHeader>
            <CardContent>
              {!ready && (
                <p className="mb-3 text-sm text-muted-foreground">Arch a propustky připravíte, až bude mít lekce cíl a kritéria.</p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline" disabled={!ready}>
                  <Link to={ready ? `/lekce/${lesson.id}/tisk/arch${classQuery}` : "#"} target="_blank" aria-disabled={!ready} className={!ready ? "pointer-events-none opacity-50" : undefined}>
                    <ClipboardList />
                    Hodnoticí arch
                  </Link>
                </Button>
                <Button asChild variant="outline" disabled={!ready}>
                  <Link to={ready ? `/lekce/${lesson.id}/tisk/propustky${classQuery}` : "#"} target="_blank" aria-disabled={!ready} className={!ready ? "pointer-events-none opacity-50" : undefined}>
                    <FileText />
                    Propustky
                  </Link>
                </Button>
                <Button variant="outline" disabled={!ready || !classId} onClick={() => setQrOpen(true)}>
                  <QrCode />
                  QR pro žáky
                </Button>
                <Button asChild>
                  <Link to={`/lekce/${lesson.id}/zaznam${classQuery}`}>
                    <Users />
                    Zaznamenat důkazy v hodině
                  </Link>
                </Button>
                <Button variant="outline" disabled={!ready} onClick={() => setPaperOpen(true)}>
                  <Upload />
                  Nahrát vyplněné propustky
                </Button>
                <Button variant="outline" disabled={!classId} onClick={() => setPhotoQrOpen(true)}>
                  <Camera />
                  QR na fotky prací
                </Button>
                <Button variant="outline" onClick={() => setScanOpen(true)}>
                  <ScanLine />
                  Nahrát sken práce
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Propustky</CardTitle>
            </CardHeader>
            <CardContent>
              <LessonExitTickets lessonId={lesson.id} criteria={lesson.criteria} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Kdo je kde</CardTitle>
            </CardHeader>
            <CardContent>
              <LessonLevelsOverview lesson={lesson} classId={classId} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Historie změn</CardTitle>
            </CardHeader>
            <CardContent>
              <LessonHistory lessonId={lesson.id} />
            </CardContent>
          </Card>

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
