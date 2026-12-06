import { useMemo, useState } from "react";
import { PrintMenu } from "@/components/print/PrintMenu";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { BookOpen, Check, Copy, MoreHorizontal, Plus, Sparkles, Undo2 } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { ListSkeleton } from "@/components/shared/ListSkeleton";
import { SearchBar } from "@/components/shared/SearchBar";
import { ALL, FilterSelect } from "@/components/shared/FilterSelect";
import { AssignClassDialog } from "@/components/library/AssignClassDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { useClasses } from "@/hooks/useClasses";
import { useSubjects } from "@/hooks/useSubjects";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useCopyLesson, useLessonLibrary, useSetLessonClassStatus } from "@/hooks/useLessonLibrary";
import { SCHOOL_MONTHS } from "@/constants/schoolYear";
import { MK_LEVEL_LABELS } from "@/lib/taxonomy";
import {
  GROUPING_LABELS,
  goalOf,
  groupLessons,
  type LessonClassStatus,
  type LibraryCard,
  type LibraryGrouping,
} from "@/lib/library";
import { cn } from "@/lib/utils";

const STATUS_LABELS: Record<LessonClassStatus, string> = { planned: "Naplánováno", taught: "Probráno" };

function LessonCard({ card, onAssign }: { card: LibraryCard; onAssign: (card: LibraryCard) => void }) {
  const { lesson, placement } = card;
  const goal = goalOf(lesson);
  const criteria = goal?.evaluation_criteria?.length ?? 0;
  const setStatus = useSetLessonClassStatus();
  const copy = useCopyLesson();
  const { toast } = useToast();
  const navigate = useNavigate();
  const href = placement ? `/lekce/${lesson.id}?trida=${placement.class_id}` : `/lekce/${lesson.id}`;

  const makeCopy = async () => {
    try {
      const id = await copy.mutateAsync({ lessonId: lesson.id });
      toast({ title: "Kopie je v knihovně" });
      navigate(`/lekce/${id}`);
    } catch (e) {
      toast({ title: "Kopii se nepodařilo vytvořit", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  return (
    <li className="flex items-start gap-3 rounded-xl border bg-card p-3">
      <div className="min-w-0 flex-1">
        <Link to={href} className="font-medium hover:underline">
          {lesson.title}
        </Link>
        {goal && (
          <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{goal.pupil_text || goal.title}</p>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          {goal?.mk_level && <Badge variant="outline">Úroveň {goal.mk_level} · {MK_LEVEL_LABELS[goal.mk_level]}</Badge>}
          <span className="text-muted-foreground">
            {criteria === 0 ? "bez kritérií" : `${criteria} ${criteria === 1 ? "kritérium" : criteria < 5 ? "kritéria" : "kritérií"}`}
          </span>
          {lesson.month && <span className="text-muted-foreground">· {lesson.month}</span>}
          {lesson.status === "draft" && <Badge variant="secondary">Návrh</Badge>}
          {lesson.lesson_classes.map((p) => (
            <Badge key={p.class_id} variant="secondary" className={cn(p.status === "taught" && "bg-ready text-ready-foreground")}>
              {p.classes?.name}
              {p.status === "taught" && <Check className="ml-1 h-3 w-3" aria-label="probráno" />}
            </Badge>
          ))}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {placement && (
          <Button
            size="sm"
            variant={placement.status === "taught" ? "secondary" : "outline"}
            disabled={setStatus.isPending}
            onClick={() =>
              setStatus.mutate({
                lessonId: lesson.id,
                classId: placement.class_id,
                status: placement.status === "taught" ? "planned" : "taught",
              })
            }
          >
            {placement.status === "taught" ? <Undo2 /> : <Check />}
            {placement.status === "taught" ? "Probráno" : "Probráno v této třídě"}
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="ghost" aria-label={`Akce s lekcí ${lesson.title}`}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onAssign(card)}>
              <Plus className="h-4 w-4" /> Přiřadit třídě
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={makeCopy}>
              <Copy className="h-4 w-4" /> Udělat kopii
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}

/**
 * Knihovna lekcí (zadání v3 kap. 5.3): all lessons in one place, grouped by
 * class, topic or subject. Filters live in the URL.
 */
export default function Lekce() {
  usePageTitle("Lekce");
  const [params, setParams] = useSearchParams();
  const grouping = (["tridy", "temata", "predmety"].includes(params.get("podle") ?? "") ? params.get("podle") : "tridy") as LibraryGrouping;
  const classId = params.get("trida") ?? ALL;
  const subjectId = params.get("predmet") ?? ALL;
  const month = params.get("mesic") ?? ALL;
  const status = params.get("stav") ?? ALL;
  const [query, setQuery] = useState("");
  const [assigning, setAssigning] = useState<LibraryCard | null>(null);

  const { data: lessons = [], isLoading } = useLessonLibrary();
  const { data: classes = [] } = useClasses();
  const { data: subjects = [] } = useSubjects();

  const set = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === ALL || (key === "podle" && value === "tridy")) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true },
    );

  const groups = useMemo(
    () =>
      groupLessons(lessons, grouping, {
        classId: classId === ALL ? undefined : classId,
        subjectId: subjectId === ALL ? undefined : subjectId,
        month: month === ALL ? undefined : month,
        status: status === ALL ? undefined : (status as LessonClassStatus),
        query,
      }),
    [lessons, grouping, classId, subjectId, month, status, query],
  );

  return (
    <AppLayout>
      <div className="mx-auto max-w-4xl pb-12">
        <PageHeader
          title="Lekce"
          help="Všechny vaše lekce na jednom místě. Jednu lekci můžete učit ve více třídách: úpravy se projeví všude, „probráno“, QR a úrovně žáků má každá třída své."
          actions={
            <div className="flex flex-wrap gap-2">
              <PrintMenu />
              <Button asChild variant="outline">
                <Link to="/predmety">
                  <BookOpen />
                  Tematické plány
                </Link>
              </Button>
              <Button asChild>
                <Link to="/lekce/novy-plan">
                  <Sparkles />
                  Naplánovat lekce
                </Link>
              </Button>
            </div>
          }
        />

        <div className="mb-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Seskupit podle">
          {(Object.keys(GROUPING_LABELS) as LibraryGrouping[]).map((g) => (
            <Button
              key={g}
              size="sm"
              role="radio"
              aria-checked={grouping === g}
              variant={grouping === g ? "default" : "outline"}
              onClick={() => set("podle", g)}
            >
              {GROUPING_LABELS[g]}
            </Button>
          ))}
        </div>

        <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <div className="sm:w-64">
            <SearchBar placeholder="Hledat lekci nebo cíl…" value={query} onChange={setQuery} />
          </div>
          <FilterSelect
            label="Třída"
            value={classId}
            onChange={(v) => set("trida", v)}
            allLabel="Všechny třídy"
            options={classes.map((c) => ({ value: c.id, label: c.name }))}
            className="sm:w-36"
          />
          <FilterSelect
            label="Předmět"
            value={subjectId}
            onChange={(v) => set("predmet", v)}
            allLabel="Všechny předměty"
            options={subjects.map((s) => ({ value: s.id, label: s.name }))}
          />
          <FilterSelect
            label="Měsíc"
            value={month}
            onChange={(v) => set("mesic", v)}
            allLabel="Všechny měsíce"
            options={SCHOOL_MONTHS.map((m) => ({ value: m, label: m }))}
            className="sm:w-44"
          />
          <FilterSelect
            label="Stav"
            value={status}
            onChange={(v) => set("stav", v)}
            allLabel="Naplánováno i probráno"
            options={(Object.keys(STATUS_LABELS) as LessonClassStatus[]).map((s) => ({ value: s, label: STATUS_LABELS[s] }))}
            className="sm:w-56"
          />
        </div>

        {isLoading ? (
          <ListSkeleton />
        ) : lessons.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="Zatím žádné lekce"
            action={
              <Button asChild>
                <Link to="/lekce/novy-plan">Naplánovat lekce z plánu</Link>
              </Button>
            }
          >
            Nahrajte tematický plán nebo svou část ŠVP a Buddy navrhne lekce s cíli, kritérii a průběhem hodiny.
          </EmptyState>
        ) : groups.length === 0 ? (
          <p className="text-sm text-muted-foreground">Filtru neodpovídá žádná lekce.</p>
        ) : (
          <div className="space-y-6">
            {groups.map((g) => (
              <section key={g.key || "none"}>
                <h2 className="mb-2 text-sm font-medium text-muted-foreground">
                  {g.title} <span className="font-normal">· {g.cards.length}</span>
                </h2>
                <ul className="space-y-2">
                  {g.cards.map((card) => (
                    <LessonCard key={card.key} card={card} onAssign={setAssigning} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>

      {assigning && (
        <AssignClassDialog
          lessonId={assigning.lesson.id}
          lessonTitle={assigning.lesson.title}
          usedIn={assigning.lesson.lesson_classes.map((p) => p.class_id)}
          open
          onOpenChange={(o) => !o && setAssigning(null)}
        />
      )}
    </AppLayout>
  );
}
