import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { BookOpen, Check, ChevronDown, CirclePlus, CircleX, Copy, MoreHorizontal, Plus, Search, Trash2, Undo2 } from "lucide-react";
import { DeleteLessonDialog } from "@/components/lesson/DeleteLessonDialog";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { SectionTabs } from "@/components/layout/SectionTabs";
import { UCIVO_TABS } from "@/lib/sections";
import { EmptyState } from "@/components/shared/EmptyState";
import { FilterChip } from "@/components/shared/FilterChip";
import { ListSkeleton } from "@/components/shared/ListSkeleton";
import { AssignClassDialog } from "@/components/library/AssignClassDialog";
import { NewLessonDialog } from "@/components/library/NewLessonDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { useClasses } from "@/hooks/useClasses";
import { useSubjects } from "@/hooks/useSubjects";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useCopyLesson, useLessonLibrary, useSetLessonClassStatus } from "@/hooks/useLessonLibrary";
import { monthOrder } from "@/constants/schoolYear";
import { libraryRows, type LessonClassStatus, type LibraryLesson, type LibraryRow, type LibrarySort } from "@/lib/library";
import { cn } from "@/lib/utils";

const STATUS_LABELS: Record<LessonClassStatus, string> = { planned: "Naplánováno", taught: "Probráno" };
const SECTION_LABEL = "mb-3 text-small uppercase tracking-[0.12em] text-muted-foreground";

function FilterRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-6">
      <span className="w-20 shrink-0 text-xs font-semibold uppercase tracking-wider text-subtle">{label}</span>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function dateLabel(row: LibraryRow) {
  if (row.taughtOn) return new Date(row.taughtOn).toLocaleDateString("cs-CZ", { day: "numeric", month: "numeric", year: "2-digit" });
  return row.lesson.month ?? "";
}

function LessonRow({ row, onAssign, onDelete }: { row: LibraryRow; onAssign: (lesson: LibraryLesson) => void; onDelete: (row: LibraryRow) => void }) {
  const { lesson, placement, placements } = row;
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
    <TableRow>
      <TableCell className="min-w-[13rem] pl-0">
        <Link to={href} className="text-p text-foreground hover:underline">
          {lesson.title}
        </Link>
        {lesson.status === "draft" && <Badge variant="secondary" className="ml-2">Návrh</Badge>}
      </TableCell>
      <TableCell className="text-sidebar-foreground">{lesson.subjects?.name ?? ""}</TableCell>
      <TableCell>
        <div className="flex flex-wrap gap-1">
          {placements.map((p) => (
            <Badge key={p.class_id} variant="secondary" className={cn(p.status === "taught" && "bg-ready text-ready-foreground")}>
              {p.classes?.name}
              {p.status === "taught" && <Check className="ml-1 h-3 w-3" aria-label="probráno" />}
            </Badge>
          ))}
        </div>
      </TableCell>
      <TableCell className="whitespace-nowrap text-sidebar-foreground">{dateLabel(row)}</TableCell>
      <TableCell className="pr-0">
        <div className="flex items-center justify-end gap-1">
          {placement && (
            <Button
              size="sm"
              variant={placement.status === "taught" ? "secondary" : "outline"}
              disabled={setStatus.isPending}
              onClick={() =>
                setStatus.mutate({ lessonId: lesson.id, classId: placement.class_id, status: placement.status === "taught" ? "planned" : "taught" })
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
              <DropdownMenuItem onSelect={() => onAssign(lesson)}>
                <Plus className="h-4 w-4" /> Přiřadit třídě
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={makeCopy}>
                <Copy className="h-4 w-4" /> Udělat kopii
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onDelete(row)} className="text-destructive focus:text-destructive">
                <Trash2 className="h-4 w-4" /> Smazat lekci
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </TableCell>
    </TableRow>
  );
}

function SortHead({ label, value, sort, onSort, className }: { label: string; value: "nazev" | "datum"; sort: LibrarySort; onSort: (s: LibrarySort) => void; className?: string }) {
  const active = sort.replace("-", "") === value;
  const desc = sort.startsWith("-");
  return (
    <TableHead className={className} aria-sort={active ? (desc ? "descending" : "ascending") : "none"}>
      <button type="button" onClick={() => onSort(active && !desc ? (`-${value}` as LibrarySort) : value)} className="inline-flex items-center gap-1.5 whitespace-nowrap uppercase tracking-wider hover:text-foreground">
        {label}
        <ChevronDown className={cn("h-4 w-4 transition-transform", !active && "opacity-30", active && desc && "rotate-180")} aria-hidden="true" />
      </button>
    </TableHead>
  );
}

/** Comma-separated chips in the URL (`?predmet=a,b`). */
const listParam = (params: URLSearchParams, key: string) => (params.get(key) ?? "").split(",").filter(Boolean);

/**
 * Knihovna lekcí (zadání v3 kap. 5.3; look of the teacher's design 8. 12. 2026):
 * search, a box of filter chips (subject, class, month, state) and every lesson
 * in one table. Filters and sorting live in the URL.
 */
export default function Lekce() {
  usePageTitle("Lekce");
  const [params, setParams] = useSearchParams();
  const subjectIds = listParam(params, "predmet");
  const classIds = listParam(params, "trida");
  const months = listParam(params, "mesic");
  const statuses = listParam(params, "stav") as LessonClassStatus[];
  const sort = (["nazev", "-nazev", "datum", "-datum"].includes(params.get("razeni") ?? "") ? params.get("razeni") : "nazev") as LibrarySort;
  const [query, setQuery] = useState("");
  const [assigning, setAssigning] = useState<LibraryLesson | null>(null);
  const [deleting, setDeleting] = useState<LibraryRow | null>(null);

  const { data: lessons = [], isLoading } = useLessonLibrary();
  const { data: classes = [] } = useClasses();
  const { data: subjects = [] } = useSubjects();
  const [newOpen, setNewOpen] = useState(false);

  const update = (key: string, value: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        next.delete("podle");
        return next;
      },
      { replace: true },
    );
  const toggle = (key: string, list: string[], value: string) => {
    const next = list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
    update(key, next.join(",") || null);
  };

  // Only months and subjects the library actually has, so the box stays short.
  const lessonMonths = useMemo(
    () => [...new Set(lessons.map((l) => l.month?.trim()).filter(Boolean) as string[])].sort((a, b) => monthOrder(a) - monthOrder(b)),
    [lessons],
  );
  const usedSubjects = useMemo(() => subjects.filter((s) => lessons.some((l) => l.subject_id === s.id)), [subjects, lessons]);

  const rows = useMemo(
    () => libraryRows(lessons, { subjectIds, classIds, months, statuses, query }, sort),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lessons, params, query],
  );

  return (
    <AppLayout>
      <div className="mx-auto max-w-5xl pb-12">
        <PageHeader
          title="Učivo"
          help="Všechny vaše lekce na jednom místě. Jednu lekci můžete učit ve více třídách: úpravy se projeví všude, „probráno“, QR a úrovně žáků má každá třída své."
          actions={
            <Button onClick={() => setNewOpen(true)}>
              <Plus />
              Nová lekce
            </Button>
          }
        />
        <SectionTabs tabs={UCIVO_TABS} label="Učivo" />
        <NewLessonDialog open={newOpen} onOpenChange={setNewOpen} />

        {isLoading ? (
          <ListSkeleton />
        ) : lessons.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="Zatím žádné lekce"
            action={
              <>
                <Button onClick={() => setNewOpen(true)}>
                  <Plus />
                  Nová lekce
                </Button>
                <Button asChild variant="outline">
                  <Link to="/lekce/novy-plan">Naplánovat lekce z plánu</Link>
                </Button>
              </>
            }
          >
            Vytvořte lekci, nebo nahrajte tematický plán či svou část ŠVP a Tiny navrhne lekce s cíli, kritérii a průběhem hodiny.
          </EmptyState>
        ) : (
          <div className="space-y-10">
            <section>
              <h2 className={SECTION_LABEL}>Vyhledávat</h2>
              <label className="flex items-center gap-3 rounded-2xl border border-border px-5 py-3 focus-within:border-primary">
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Název lekce, téma nebo cíl"
                  aria-label="Hledat lekci"
                  className="w-full bg-transparent text-p outline-none placeholder:text-muted-foreground"
                />
                <Search className="h-5 w-5 shrink-0 text-sidebar-foreground" aria-hidden="true" />
              </label>
            </section>

            <section>
              <h2 className={SECTION_LABEL}>Filtrovat</h2>
              <div className="space-y-4 rounded-2xl border border-border p-5">
                {usedSubjects.length > 0 && (
                  <FilterRow label="Předmět">
                    {usedSubjects.map((s) => (
                      <FilterChip key={s.id} label={s.name} active={subjectIds.includes(s.id)} onToggle={() => toggle("predmet", subjectIds, s.id)} />
                    ))}
                  </FilterRow>
                )}
                {classes.length > 0 && (
                  <FilterRow label="Třída">
                    {classes.map((c) => (
                      <FilterChip key={c.id} label={c.name} active={classIds.includes(c.id)} onToggle={() => toggle("trida", classIds, c.id)} />
                    ))}
                  </FilterRow>
                )}
                {lessonMonths.length > 1 && (
                  <FilterRow label="Měsíc">
                    {lessonMonths.map((m) => (
                      <FilterChip key={m} label={m} active={months.includes(m)} onToggle={() => toggle("mesic", months, m)} />
                    ))}
                  </FilterRow>
                )}
                <FilterRow label="Stav">
                  {(Object.keys(STATUS_LABELS) as LessonClassStatus[]).map((st) => (
                    <FilterChip key={st} label={STATUS_LABELS[st]} active={statuses.includes(st)} onToggle={() => toggle("stav", statuses, st)} />
                  ))}
                </FilterRow>
              </div>
            </section>

            {rows.length === 0 ? (
              <p className="text-p text-muted-foreground">Filtru neodpovídá žádná lekce.</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <SortHead label="Název lekce" value="nazev" sort={sort} onSort={(v) => update("razeni", v === "nazev" ? null : v)} className="pl-0" />
                      <TableHead>Předmět</TableHead>
                      <TableHead>Třídy</TableHead>
                      <SortHead label="Datum" value="datum" sort={sort} onSort={(v) => update("razeni", v)} />
                      <TableHead className="pr-0">
                        <span className="sr-only">Akce</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <LessonRow key={row.lesson.id} row={row} onAssign={setAssigning} onDelete={setDeleting} />
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        )}
      </div>

      {assigning && (
        <AssignClassDialog
          lessonId={assigning.id}
          lessonTitle={assigning.title}
          usedIn={assigning.lesson_classes.map((p) => p.class_id)}
          open
          onOpenChange={(o) => !o && setAssigning(null)}
        />
      )}
      <DeleteLessonDialog
        lesson={deleting ? { id: deleting.lesson.id, title: deleting.lesson.title } : null}
        classNames={(deleting?.placements ?? []).map((p) => p.classes?.name ?? "").filter(Boolean)}
        onOpenChange={(open) => !open && setDeleting(null)}
      />
    </AppLayout>
  );
}
