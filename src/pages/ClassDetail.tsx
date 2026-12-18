import { NeedsBadges } from "@/components/student/NeedsBadges";
import { useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Archive, Camera, FileText, Lightbulb, Mic, Paperclip, Pencil, UserMinus, UserPlus, Users } from "lucide-react";
import { EditClassDialog } from "@/components/class/EditClassDialog";
import { ClassGroups } from "@/components/class/ClassGroups";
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
import { ImportPupilsDialog } from "@/components/shared/ImportPupilsDialog";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { ListSkeleton } from "@/components/shared/ListSkeleton";
import { ReadinessBadge } from "@/components/shared/ReadinessBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useArchiveClass, useClasses, useRemovePupilFromClass, useRenameClass } from "@/hooks/useClasses";
import { GradeSelect } from "@/components/class/GradeSelect";
import { gradeLabel } from "@/constants/schoolYear";
import { useClassOverview, type ProofKind } from "@/hooks/useClassOverview";
import { usePageTitle } from "@/hooks/usePageTitle";
import { currentPeriod, schoolPeriods } from "@/constants/schoolYear";
import { READINESS_LABELS, type Readiness } from "@/lib/readiness";

const PROOF_COLUMNS: { kind: ProofKind; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { kind: "text", label: "Poznámky", icon: FileText },
  { kind: "camera", label: "Fotky", icon: Camera },
  { kind: "voice", label: "Nahrávky", icon: Mic },
  { kind: "file", label: "Soubory", icon: Paperclip },
];

const SUMMARY_ORDER: Readiness[] = ["ready", "partial", "missing"];

/**
 * A class (zadání kap. 4.4, Veronika's ClassesView): its pupils with their
 * proofs by type and the readiness semafor for the chosen term.
 */
export default function ClassDetail() {
  const { classId } = useParams<{ classId: string }>();
  const { data: classes = [] } = useClasses({ withArchived: true });
  const cls = classes.find((c) => c.id === classId);
  usePageTitle(cls?.name ?? "Třída");

  const periods = useMemo(() => schoolPeriods(new Date()), []);
  const [periodId, setPeriodId] = useState(() => currentPeriod(new Date()).id);
  const period = periods.find((p) => p.id === periodId) ?? periods[0];
  const { data, isLoading } = useClassOverview(classId, period);
  const [importOpen, setImportOpen] = useState(false);
  // "Upravit třídu" is a dialog; the old /tridy/:id/upravit opens it through ?upravit=1.
  const [params, setParams] = useSearchParams();
  const editOpen = params.get("upravit") === "1";
  const setEditOpen = (o: boolean) => setParams(o ? { upravit: "1" } : {}, { replace: true });
  const archive = useArchiveClass();
  const setGrade = useRenameClass();
  const removePupil = useRemovePupilFromClass();
  const { toast } = useToast();
  const [toRemove, setToRemove] = useState<{ id: string; name: string } | null>(null);
  const addPupils = (
    <Button variant="outline" onClick={() => setImportOpen(true)}>
      <UserPlus />
      Přidat žáky
    </Button>
  );

  const summary = SUMMARY_ORDER.map((status) => ({
    status,
    count: data?.rows.filter((r) => r.readiness.status === status).length ?? 0,
  }));
  const anyMissing = data?.rows.some((r) => r.readiness.status === "partial" || r.readiness.status === "missing");

  return (
    <AppLayout>
      <div className="mx-auto max-w-5xl">
        <PageHeader
          breadcrumbs={[{ label: "Třídy", href: "/tridy" }, { label: cls?.name ?? "…" }]}
          title={cls?.name ?? "Třída"}
          help="Žáci třídy s počty důkazů o učení a semaforem připravenosti. Žák je připravený na hodnocení, když od vás má úroveň u všech kritérií lekcí, které jste v období probrali."
          actions={
            <>
              <Button variant="ghost" onClick={() => setEditOpen(true)}>
                <Pencil />
                Upravit třídu
              </Button>
              {data && data.rows.length > 0 && addPupils}
              {anyMissing && (
                <Button asChild>
                  <Link to={`/napady?trida=${classId}`}>
                    <Lightbulb />
                    Doplnit chybějící
                  </Link>
                </Button>
              )}
            </>
          }
        />

        {cls && !cls.grade ? (
          // Every class needs its grade (teacher's decision 18. 12. 2026); older ones are asked here.
          <div className="mb-8 space-y-4 rounded-2xl border border-primary/60 p-6">
            <div className="space-y-1">
              <p className="font-medium">Doplňte ročník třídy</p>
              <p className="text-sm text-muted-foreground">Podle něj Tiny vybírá výstupy z RVP a přizpůsobuje cíle i lekce věku žáků.</p>
            </div>
            <GradeSelect
              value=""
              onChange={(grade) =>
                setGrade.mutate(
                  { classId: cls.id, grade },
                  { onSuccess: () => toast({ title: `Ročník uložen: ${gradeLabel(grade)}` }) },
                )
              }
            />
          </div>
        ) : cls?.grade ? (
          <p className="-mt-2 mb-6 text-sm text-muted-foreground">Ročník: {gradeLabel(cls.grade)}</p>
        ) : null}

        {cls?.archived_at && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/60 px-4 py-3 text-sm">
            <span className="flex items-center gap-2 text-muted-foreground">
              <Archive className="h-4 w-4" />
              Třída je archivovaná. V nabídkách se neukazuje, data zůstávají.
            </span>
            <Button size="sm" variant="outline" disabled={archive.isPending} onClick={() => archive.mutate({ classId: cls.id, archived: false })}>
              Obnovit třídu
            </Button>
          </div>
        )}

        <div className="mb-5 flex flex-wrap items-center gap-3">
          <Select value={periodId} onValueChange={setPeriodId}>
            <SelectTrigger aria-label="Období" className="w-56 bg-card">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {periods.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {data && data.taughtLessons > 0 && (
            <div className="flex flex-wrap gap-2 text-sm text-muted-foreground">
              {summary.map((s) => (
                <span key={s.status}>
                  {READINESS_LABELS[s.status]}: <span className="font-medium text-foreground">{s.count}</span>
                </span>
              ))}
              <span>· probráno {data.taughtLessons} lekcí, {data.taughtCriteria} kritérií</span>
            </div>
          )}
        </div>

        {isLoading ? (
          <ListSkeleton variant="row" />
        ) : !data || data.rows.length === 0 ? (
          <EmptyState
            icon={Users}
            title="Třída zatím nemá žáky"
            action={addPupils}
          >
            Jména můžete vložit ze seznamu, nebo nahrát fotku či PDF třídní listiny.
          </EmptyState>
        ) : (
          <>
            {data.taughtLessons === 0 && (
              <p className="mb-3 rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground">
                V tomto období zatím nemáte žádnou lekci označenou jako probranou. Semafor se rozsvítí, až lekci v plánu
                označíte <span className="font-medium text-foreground">Probráno</span>. Lekce pro třídu připravíte v{" "}
                <Link to="/lekce/novy-plan" state={{ classId }} className="font-medium text-foreground underline">
                  generátoru lekcí
                </Link>
                .
              </p>
            )}
            <div className="overflow-x-auto rounded-xl border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Žák</TableHead>
                    {PROOF_COLUMNS.map((c) => (
                      <TableHead key={c.kind} className="text-center" title={c.label}>
                        <c.icon className="mx-auto h-4 w-4" aria-label={c.label} />
                      </TableHead>
                    ))}
                    <TableHead>Připravenost</TableHead>
                    <TableHead className="w-12">
                      <span className="sr-only">Odebrat</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.rows.map(({ pupil, proofs, readiness }) => (
                    <TableRow key={pupil.id}>
                      <TableCell>
                        <Link to={`/zaci/${pupil.id}`} className="font-medium hover:underline">
                          {pupil.first_name} {pupil.last_name}
                        </Link>
                        <NeedsBadges pupil={pupil} className="ml-2" />
                      </TableCell>
                      {PROOF_COLUMNS.map((c) => (
                        <TableCell key={c.kind} className={`text-center tabular-nums ${proofs[c.kind] ? "" : "text-subtle"}`}>
                          {proofs[c.kind]}
                        </TableCell>
                      ))}
                      <TableCell>
                        <ReadinessBadge result={readiness} />
                      </TableCell>
                      <TableCell>
                        <Button
                          size="icon"
                          variant="ghost"
                          title="Odebrat ze třídy"
                          aria-label={`Odebrat ${pupil.first_name} ${pupil.last_name} ze třídy`}
                          onClick={() => setToRemove({ id: pupil.id, name: `${pupil.first_name} ${pupil.last_name}` })}
                        >
                          <UserMinus />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="mt-12">
              <ClassGroups classId={classId!} pupils={data.rows.map((r) => r.pupil)} />
            </div>
          </>
        )}
      </div>
      {classId && <ImportPupilsDialog classId={classId} open={importOpen} onOpenChange={setImportOpen} />}
      <EditClassDialog cls={cls} open={editOpen} onOpenChange={setEditOpen} />
      <AlertDialog open={!!toRemove} onOpenChange={(o) => !o && setToRemove(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Odebrat {toRemove?.name} ze třídy?</AlertDialogTitle>
            <AlertDialogDescription>
              Žák zůstane mezi vašimi žáky i se svými úrovněmi a důkazy, jen už nebude v této třídě a jejích skupinách.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Zrušit</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (toRemove && classId)
                  removePupil.mutate(
                    { classId, studentId: toRemove.id },
                    { onError: (e) => toast({ title: "Žáka se nepodařilo odebrat", description: e.message, variant: "destructive" }) },
                  );
                setToRemove(null);
              }}
            >
              Odebrat
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
