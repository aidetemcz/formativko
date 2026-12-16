import { useEffect, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, Maximize, Printer, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { IslandMap, type Island } from "@/components/print/IslandMap";
import { PrintPage } from "@/components/print/PrintParts";
import { useClasses } from "@/hooks/useClasses";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useClassPrintLessons } from "@/hooks/usePrint";
import { monthOrder } from "@/constants/schoolYear";
import { chooseLessons, islandText } from "@/lib/print";

const ALL = "vse";

/** The page size for this print only (the app's default is A4 portrait). */
function PageSize({ size }: { size: string }) {
  useEffect(() => {
    const style = document.createElement("style");
    style.textContent = `@media print { @page { size: ${size}; margin: 10mm; } }`;
    document.head.appendChild(style);
    return () => style.remove();
  }, [size]);
  return null;
}

/**
 * Mapa ostrůvků (zadání v3 kap. 5.9): a poster of a topic's lessons for a
 * class, A3 or two A4 sheets, and a projector view where taught islands are
 * highlighted. No pupil data at all.
 */
export default function IslandMapPrint() {
  const [params, setParams] = useSearchParams();
  const classId = params.get("trida");
  const subjectId = params.get("predmet");
  const topic = params.get("tema");
  const format = params.get("format") === "a4" ? "a4" : "a3";
  const projector = params.get("projektor") === "1";
  usePageTitle(projector ? "Ostrůvky na projektor" : "Mapa ostrůvků");

  const { data: classes = [] } = useClasses({ withArchived: true });
  const { data: all = [] } = useClassPrintLessons(classId);

  const set = (key: string, value: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value && value !== ALL) next.set(key, value);
        else next.delete(key);
        if (key === "trida") {
          next.delete("predmet");
          next.delete("tema");
        }
        if (key === "predmet") next.delete("tema");
        return next;
      },
      { replace: true },
    );

  const subjects = useMemo(() => {
    const m = new Map<string, string>();
    for (const l of all) if (l.subject_id && l.lessonStatus !== "draft") m.set(l.subject_id, l.subject);
    return [...m].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "cs"));
  }, [all]);
  const topics = useMemo(() => {
    const list = chooseLessons(all, { subjectId, monthOrder });
    return [...new Set(list.map((l) => l.topic?.trim()).filter(Boolean))];
  }, [all, subjectId]);
  const lessons = useMemo(() => chooseLessons(all, { subjectId, topic, monthOrder }), [all, subjectId, topic]);
  const islands: Island[] = lessons.map((l, i) => ({
    id: l.id,
    number: i + 1,
    text: islandText(l, l.goal?.pupil_text || l.goal?.title),
    taught: l.status === "taught",
  }));
  const className = classes.find((c) => c.id === classId)?.name ?? "";
  const subjectName = subjects.find((s) => s.id === subjectId)?.name ?? "";
  const title = topic || [subjectName, className].filter(Boolean).join(" · ") || "Mapa ostrůvků";
  const tooMany = islands.length > 15;

  if (projector) {
    return (
      <div className="theme-light fixed inset-0 z-50 flex flex-col bg-background p-[3vh] text-foreground">
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => document.documentElement.requestFullscreen?.().catch(() => undefined)}>
            <Maximize />
            Celá obrazovka
          </Button>
          <Button variant="ghost" size="sm" onClick={() => set("projektor", null)}>
            <X />
            Zavřít
          </Button>
        </div>
        <div className="m-auto w-full max-w-[calc(92vh*1.414)]">
          <IslandMap title={title} islands={islands} highlight />
        </div>
      </div>
    );
  }

  return (
    <div className="theme-light min-h-screen bg-background text-foreground print:bg-card">
      <PageSize size={format === "a3" ? "A3 landscape" : "A4 portrait"} />
      <div className="mx-auto max-w-4xl space-y-4 p-6 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button asChild variant="ghost">
            <Link to={classId ? `/tridy/${classId}` : "/lekce"}>
              <ArrowLeft />
              Zpět
            </Link>
          </Button>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => set("projektor", "1")} disabled={islands.length === 0}>
              <Maximize />
              Na projektor
            </Button>
            <Button onClick={() => window.print()} disabled={islands.length === 0}>
              <Printer />
              Vytisknout nebo uložit jako PDF
            </Button>
          </div>
        </div>
        <h1 className="text-3xl font-light md:text-[2.125rem] md:leading-tight">Mapa ostrůvků na nástěnku</h1>
        <p className="text-sm text-muted-foreground">
          Ostrůvky jsou lekce v pořadí, na každém číslo a cíl pro žáky (nebo zkrácený „text na ostrůvek“ z lekce). Bez jmen a bez
          úrovní: žáci si na nástěnku lepí vlastní značku.
        </p>
        <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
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
            <Label>Téma</Label>
            <Select value={topic ?? ALL} onValueChange={(v) => set("tema", v)} disabled={!classId}>
              <SelectTrigger className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Celý plán</SelectItem>
                {topics.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Papír</Label>
            <Select value={format} onValueChange={(v) => set("format", v === "a3" ? null : v)}>
              <SelectTrigger className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="a3">A3 na šířku</SelectItem>
                <SelectItem value="a4">A4 na dva listy</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        {tooMany && (
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground">
            Na mapě je {islands.length} ostrůvků. Čitelnější bude vybrat jedno téma.
          </p>
        )}
        {classId && islands.length === 0 && (
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground">V tomto výběru nejsou žádné lekce přiřazené třídě.</p>
        )}
      </div>

      {islands.length > 0 && (
        <div className="px-6 pb-10 print:p-0">
          {format === "a3" ? (
            <PrintPage landscape className="max-w-[420mm]">
              <IslandMap title={title} islands={islands} />
            </PrintPage>
          ) : (
            // Two A4 sheets on end: the left and the right half of the A3 poster.
            [0, 1].map((half) => (
              <PrintPage key={half}>
                <p className="mb-1 text-xs text-muted-foreground">{half === 0 ? "Levá" : "Pravá"} polovina · slepte k sobě</p>
                <div className="aspect-[0.707] w-full overflow-hidden">
                  <div className={half === 0 ? "w-[200%]" : "w-[200%] -translate-x-1/2"}>
                    <IslandMap title={title} islands={islands} />
                  </div>
                </div>
              </PrintPage>
            ))
          )}
        </div>
      )}
    </div>
  );
}
