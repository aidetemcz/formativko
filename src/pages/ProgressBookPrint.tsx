import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, Loader2, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PrintPage } from "@/components/print/PrintParts";
import { BookCover, BookPageSheet, type BookEntry } from "@/components/print/ProgressBook";
import { useClasses } from "@/hooks/useClasses";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useProfile } from "@/hooks/useProfile";
import { useApprovedIndividualizations, useClassPrintLessons, useClassPupils, useSheetCodes } from "@/hooks/usePrint";
import { monthOrder, monthsInPeriod, schoolPeriods } from "@/constants/schoolYear";
import { bookPages, chooseLessons, pupilTemplate, sharedTemplate, sheetKey } from "@/lib/print";

const ALL = "vse";

/**
 * Kniha pokroku (zadání v3 kap. 5.9): for a class (or one pupil), a subject
 * or all, and a term. Printed ahead from the lessons planned for the class;
 * "od data" prints only the lessons added since, as supplementary pages.
 */
export default function ProgressBookPrint() {
  usePageTitle("Kniha pokroku");
  const [params, setParams] = useSearchParams();
  const classId = params.get("trida");
  const pupilId = params.get("zak");
  const subjectId = params.get("predmet");
  const periods = schoolPeriods(new Date());
  const period = periods.find((p) => p.id === params.get("obdobi")) ?? periods[0];
  const from = params.get("od");

  const { data: classes = [] } = useClasses({ withArchived: true });
  const { data: pupils = [] } = useClassPupils(classId);
  const { data: all = [], isLoading } = useClassPrintLessons(classId);
  const { profile } = useProfile();
  const address = profile?.pupil_address ?? "ty";

  const set = (key: string, value: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value && value !== ALL) next.set(key, value);
        else next.delete(key);
        if (key === "trida") next.delete("zak");
        return next;
      },
      { replace: true },
    );

  const subjects = useMemo(() => {
    const m = new Map<string, string>();
    for (const l of all) if (l.subject_id) m.set(l.subject_id, l.subject);
    return [...m].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "cs"));
  }, [all]);

  const lessons = useMemo(
    () => chooseLessons(all, { subjectId, months: monthsInPeriod(period), from, monthOrder }),
    [all, subjectId, period, from],
  );
  const pages = useMemo(
    () => bookPages(lessons.map((l) => ({ ...l, topic: subjectId ? l.topic : `${l.subject}: ${l.topic?.trim() || "Bez tématu"}` }))),
    [lessons, subjectId],
  );
  const chosenPupils = pupilId ? pupils.filter((p) => p.id === pupilId) : pupils;
  const { data: individuals = [] } = useApprovedIndividualizations(lessons.map((l) => l.id));
  const own = useMemo(() => new Map(individuals.map((i) => [`${i.student_id}:${i.lesson_id}`, i])), [individuals]);
  const requests = useMemo(
    () => chosenPupils.flatMap((p) => pages.map((pg) => ({ student_id: p.id, lesson_ids: pg.lessons.map((l) => l.id) }))),
    [chosenPupils, pages],
  );
  const codes = useSheetCodes("kniha", classId, requests);
  const numberOf = new Map(lessons.map((l, i) => [l.id, i + 1]));
  const className = classes.find((c) => c.id === classId)?.name ?? "";
  const subjectName = subjects.find((s) => s.id === subjectId)?.name ?? "Všechny předměty";

  return (
    <div className="theme-light min-h-screen bg-background text-foreground print:bg-card">
      <div className="mx-auto max-w-4xl space-y-4 p-6 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button asChild variant="ghost">
            <Link to={classId ? `/tridy/${classId}` : "/lekce"}>
              <ArrowLeft />
              Zpět
            </Link>
          </Button>
          <Button onClick={() => window.print()} disabled={!classId || lessons.length === 0 || codes.isLoading}>
            {codes.isLoading ? <Loader2 className="animate-spin" /> : <Printer />}
            Vytisknout nebo uložit jako PDF
          </Button>
        </div>
        <h1 className="text-3xl font-light md:text-[2.125rem] md:leading-tight">Kniha pokroku</h1>
        <p className="text-sm text-muted-foreground">
          Obálka nese jméno a nefotí se. Vnitřní stránky mají přezdívku a QR kód stránky. Žáci se schválenou individualizací mají
          v knize svá kritéria.
        </p>
        <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <Label>Třída</Label>
            <Select value={classId ?? undefined} onValueChange={(v) => set("trida", v)}>
              <SelectTrigger className="mt-1.5">
                <SelectValue placeholder="Vyberte třídu" />
              </SelectTrigger>
              <SelectContent>
                {classes.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Žák</Label>
            <Select value={pupilId ?? ALL} onValueChange={(v) => set("zak", v)} disabled={!classId}>
              <SelectTrigger className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Celá třída</SelectItem>
                {pupils.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.first_name} {p.last_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Předmět</Label>
            <Select value={subjectId ?? ALL} onValueChange={(v) => set("predmet", v)} disabled={!classId}>
              <SelectTrigger className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Všechny předměty</SelectItem>
                {subjects.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Období</Label>
            <Select value={period.id} onValueChange={(v) => set("obdobi", v)}>
              <SelectTrigger className="mt-1.5">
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
          </div>
          <div>
            <Label htmlFor="book-from">Jen lekce přidané od (doplňkové listy)</Label>
            <Input id="book-from" type="date" className="mt-1.5" value={from ?? ""} onChange={(e) => set("od", e.target.value || null)} />
          </div>
        </div>
        {classId && !isLoading && lessons.length === 0 && (
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground">
            V tomto výběru nejsou žádné lekce přiřazené třídě. Lekce přiřadíte třídě v knihovně nebo v detailu lekce.
          </p>
        )}
        {lessons.length > 0 && (
          <p className="text-sm text-muted-foreground">
            {lessons.length} {lessons.length === 1 ? "lekce" : lessons.length < 5 ? "lekce" : "lekcí"} na {pages.length}{" "}
            {pages.length === 1 ? "stránce" : "stránkách"} pro {chosenPupils.length}{" "}
            {chosenPupils.length === 1 ? "žáka" : "žáků"}.
          </p>
        )}
        {codes.error && <p className="text-sm text-destructive">QR kódy se nepodařilo připravit: {codes.error.message}</p>}
      </div>

      <div className="px-6 pb-10 print:p-0">
        {lessons.length > 0 &&
          chosenPupils.map((p) => (
            <div key={p.id}>
              {!from && (
                <PrintPage>
                  <BookCover name={`${p.first_name} ${p.last_name}`} className={className} period={period.label} subject={subjectName} />
                </PrintPage>
              )}
              {pages.map((pg) => {
                const entries: BookEntry[] = pg.lessons.map((l) => ({
                  number: numberOf.get(l.id) ?? 0,
                  title: l.title,
                  template: pupilTemplate(sharedTemplate(l.goal, l.criteria), own.get(`${p.id}:${l.id}`)),
                }));
                const ids = pg.lessons.map((l) => l.id);
                return (
                  <PrintPage key={ids.join(",")}>
                    <BookPageSheet
                      nickname={p.nickname}
                      code={codes.data?.get(sheetKey(p.id, ids)) ?? null}
                      topic={pg.topic}
                      entries={entries}
                      topicEnd={pg.topicEnd}
                      address={address}
                    />
                  </PrintPage>
                );
              })}
            </div>
          ))}
      </div>
    </div>
  );
}
