import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Loader2, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { HandoutList, PrintPage, Propustka, TickBox } from "@/components/print/PrintParts";
import { useActiveLessonClass } from "@/hooks/useLessonLibrary";
import { useLessonDetail, type LessonDetail } from "@/hooks/usePlanLessons";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useProfile } from "@/hooks/useProfile";
import { useApprovedIndividualizations, useClassPupils, useSheetCodes, type PrintPupil } from "@/hooks/usePrint";
import { getScale, scaleLetters } from "@/constants/scales";
import { templateFrom, type ExitTicketTemplate } from "@/lib/lessons";
import { pupilTemplate, sheetKey, withIds, type PrintIndividual } from "@/lib/print";

/**
 * The teacher's sheet: pupils × criteria, a box per step of the lesson's
 * scale in each cell. Pupils with their own approved criteria are marked, so
 * the teacher knows to read their row against their version.
 */
export function AssessmentSheet({
  lesson,
  pupils,
  heading,
  individual,
}: {
  lesson: LessonDetail;
  pupils: { id: string; first_name: string; last_name: string }[];
  heading: string;
  individual: Set<string>;
}) {
  return (
    <article className="text-foreground">
      <header className="border-b-2 border-foreground pb-3">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Hodnoticí arch · {heading}</p>
        <p className="mt-1 text-xl font-medium">{lesson.title}</p>
        <p className="mt-1 text-sm">Cíl: {lesson.goal?.title}</p>
        <p className="mt-2 text-sm">
          Datum: <span className="inline-block w-28 border-b border-foreground" />
        </p>
      </header>
      <ol className="mt-3 space-y-1 text-sm">
        {lesson.criteria.map((c, i) => (
          <li key={c.id}>
            <span className="font-medium">K{i + 1}</span> {c.teacher_text || c.description}
          </li>
        ))}
      </ol>
      <table className="mt-4 w-full border-collapse text-sm">
        <thead>
          <tr>
            <th className="border border-foreground/50 px-2 py-1.5 text-left">Žák</th>
            {lesson.criteria.map((c, i) => (
              <th key={c.id} className="border border-foreground/50 px-2 py-1.5">
                K{i + 1}
                <span className="mt-0.5 block text-xs font-normal">{scaleLetters(c.level_scale).replace(/–/g, " · ")}</span>
              </th>
            ))}
            <th className="border border-foreground/50 px-2 py-1.5 text-left">Poznámka</th>
          </tr>
        </thead>
        <tbody>
          {pupils.map((p) => (
            <tr key={p.id} className="break-inside-avoid">
              <td className="whitespace-nowrap border border-foreground/50 px-2 py-2">
                {p.last_name} {p.first_name}
                {individual.has(p.id) && (
                  <span className="ml-1.5 font-medium" title="Individuální kritéria">
                    ◆
                  </span>
                )}
              </td>
              {lesson.criteria.map((c) => (
                <td key={c.id} className="border border-foreground/50 px-2 py-2">
                  <span className="flex justify-center gap-1.5">
                    {getScale(c.level_scale).levels.map((l) => (
                      <TickBox key={l.code} small />
                    ))}
                  </span>
                </td>
              ))}
              <td className="w-1/4 border border-foreground/50 px-2 py-2" />
            </tr>
          ))}
        </tbody>
      </table>
      {individual.size > 0 && <p className="mt-2 text-xs">◆ žák má v této lekci individuální kritéria (najdete je v lekci, karta Individualizace).</p>}
    </article>
  );
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

type Sheet = { key: string; pupil: PrintPupil | null; individual: PrintIndividual | null };

/**
 * Printable assessment sheet or propustky for a lesson. No AI is involved:
 * everything comes from the lesson's data. The browser's print dialog saves
 * it as a PDF, which keeps Czech letters and the app's font intact.
 */
export default function LessonPrint() {
  const { lessonId, kind } = useParams<{ lessonId: string; kind: string }>();
  const isSheet = kind === "arch";
  const { data: lesson } = useLessonDetail(lessonId);
  const [params] = useSearchParams();
  // Pupils of the class the print is for (?trida=), else the lesson's first class.
  const { active } = useActiveLessonClass(lessonId, params.get("trida"));
  const classId = active?.class_id ?? null;
  const { data: pupils = [] } = useClassPupils(classId);
  const { data: individuals = [] } = useApprovedIndividualizations(lessonId ? [lessonId] : []);
  const { profile } = useProfile();
  usePageTitle(isSheet ? "Hodnoticí arch" : "Propustky");

  const [template, setTemplate] = useState<ExitTicketTemplate | null>(null);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [blank, setBlank] = useState("0");
  const [perPage, setPerPage] = useState<1 | 2>(1);
  const [handout, setHandout] = useState(true);

  useEffect(() => {
    if (lesson && !template) setTemplate(templateFrom(lesson));
  }, [lesson, template]);

  const byPupil = useMemo(() => new Map(individuals.map((i) => [i.student_id, i])), [individuals]);
  const printed = useMemo(() => pupils.filter((p) => !excluded.has(p.id)), [pupils, excluded]);
  const requests = useMemo(
    () => (isSheet || !lessonId ? [] : printed.map((p) => ({ student_id: p.id, lesson_ids: [lessonId] }))),
    [isSheet, lessonId, printed],
  );
  const codes = useSheetCodes("propustka", classId, requests);

  if (!lesson || !template) {
    return <div className="p-8 text-muted-foreground">Načítání…</div>;
  }

  const heading = [lesson.courses?.subjects?.name, active?.classes?.name].filter(Boolean).join(" · ");
  const blankCount = Math.max(0, Math.min(40, Number(blank) || 0));
  const shared = withIds(
    template,
    lesson.criteria.map((c) => c.id),
  );
  const sheets: Sheet[] = [
    ...printed.map((p) => ({ key: p.id, pupil: p, individual: byPupil.get(p.id) ?? null })),
    ...Array.from({ length: blankCount }, (_, i) => ({ key: `blank-${i}`, pupil: null, individual: null })),
  ];
  const codeOf = (p: PrintPupil | null) => (p && lessonId ? codes.data?.get(sheetKey(p.id, [lessonId])) ?? null : null);
  const address = profile?.pupil_address ?? "ty";

  return (
    <div className="theme-light min-h-screen bg-background text-foreground print:bg-card">
      <div className="mx-auto max-w-4xl space-y-4 p-6 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button asChild variant="ghost">
            <Link to={`/lekce/${lesson.id}${classId ? `?trida=${classId}` : ""}`}>
              <ArrowLeft />
              Zpět na lekci
            </Link>
          </Button>
          <Button onClick={() => window.print()} disabled={!isSheet && codes.isLoading}>
            {!isSheet && codes.isLoading ? <Loader2 className="animate-spin" /> : <Printer />}
            Vytisknout nebo uložit jako PDF
          </Button>
        </div>
        <h1 className="text-3xl font-light md:text-[2.125rem] md:leading-tight">
          {isSheet ? "Hodnoticí arch" : "Propustky"} · {lesson.title}
        </h1>
        {codes.error && <p className="text-sm text-destructive">QR kódy se nepodařilo připravit: {codes.error.message}</p>}

        {!isSheet && (
          <div className="grid gap-4 rounded-xl border bg-card p-4 md:grid-cols-2">
            <div className="space-y-3">
              <p className="text-sm font-medium">Texty propustky</p>
              <p className="text-xs text-muted-foreground">
                Úpravy platí jen pro tento tisk, lekce zůstane beze změny. Žáci se schválenou individualizací dostanou svou verzi.
              </p>
              <div>
                <Label htmlFor="print-goal">Můj cíl (cíl pro žáky)</Label>
                <Textarea
                  id="print-goal"
                  className="mt-1.5 min-h-[50px]"
                  value={template.goal}
                  onChange={(e) => setTemplate({ ...template, goal: e.target.value })}
                />
              </div>
              {template.criteria.map((c, i) => (
                <div key={i} className="space-y-1.5">
                  <Label htmlFor={`print-c${i}`}>Kritérium {i + 1}</Label>
                  <Input
                    id={`print-c${i}`}
                    value={c.pupil}
                    onChange={(e) =>
                      setTemplate({
                        ...template,
                        criteria: template.criteria.map((x, j) => (j === i ? { ...x, pupil: e.target.value } : x)),
                      })
                    }
                  />
                  {getScale(c.level_scale).levels.map((l) => (
                    <Input
                      key={l.code}
                      aria-label={`${l.label}, kritérium ${i + 1}`}
                      className="h-8 text-sm"
                      value={c.scale[l.code]}
                      onChange={(e) =>
                        setTemplate({
                          ...template,
                          criteria: template.criteria.map((x, j) =>
                            j === i ? { ...x, scale: { ...x.scale, [l.code]: e.target.value } } : x,
                          ),
                        })
                      }
                    />
                  ))}
                </div>
              ))}
            </div>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <p className="text-sm font-medium">Na stránku A4</p>
                <div className="flex gap-2">
                  {([1, 2] as const).map((n) => (
                    <Button key={n} size="sm" variant={perPage === n ? "default" : "outline"} onClick={() => setPerPage(n)}>
                      {n === 1 ? "1 propustka" : "2 propustky"}
                    </Button>
                  ))}
                </div>
              </div>
              <label className="flex items-start gap-2 text-sm">
                <Checkbox checked={handout} onCheckedChange={(v) => setHandout(v === true)} className="mt-0.5" />
                <span>
                  Jako první stránku rozdávací seznam
                  <span className="block text-xs text-muted-foreground">Jméno → přezdívka, jen pro vás. Nefotí se.</span>
                </span>
              </label>
              <div>
                <p className="text-sm font-medium">Pro koho</p>
                <p className="text-xs text-muted-foreground">Na listu je přezdívka a QR kód, ne jméno. Pořadí podle seznamu třídy.</p>
                <div className="mt-2 max-h-72 space-y-1.5 overflow-y-auto">
                  {pupils.map((p) => (
                    <label key={p.id} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={!excluded.has(p.id)}
                        onCheckedChange={(v) =>
                          setExcluded((prev) => {
                            const next = new Set(prev);
                            if (v === true) next.delete(p.id);
                            else next.add(p.id);
                            return next;
                          })
                        }
                      />
                      {p.first_name} {p.last_name}
                      <span className="text-muted-foreground">· {p.nickname}</span>
                      {byPupil.has(p.id) && <span className="text-xs text-muted-foreground">· vlastní kritéria</span>}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <Label htmlFor="print-blank">Prázdné propustky bez QR</Label>
                <Input id="print-blank" inputMode="numeric" className="mt-1.5 w-24" value={blank} onChange={(e) => setBlank(e.target.value)} />
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="px-6 pb-10 print:p-0">
        {isSheet ? (
          <PrintPage landscape>
            <AssessmentSheet lesson={lesson} pupils={pupils} heading={heading} individual={new Set(byPupil.keys())} />
          </PrintPage>
        ) : (
          <>
            {handout && printed.length > 0 && (
              <PrintPage>
                <HandoutList pupils={printed} heading={`${lesson.title} · ${heading}`} />
              </PrintPage>
            )}
            {chunk(sheets, perPage).map((page) => (
              <PrintPage key={page[0].key}>
                <div className={perPage === 2 ? "space-y-[6mm] divide-y divide-dashed divide-foreground/40 [&>*+*]:pt-[6mm]" : undefined}>
                  {page.map((s) => (
                    <Propustka
                      key={s.key}
                      template={pupilTemplate(shared, s.individual)}
                      nickname={s.pupil?.nickname ?? null}
                      code={codeOf(s.pupil)}
                      heading={heading}
                      address={address}
                      half={perPage === 2}
                    />
                  ))}
                </div>
              </PrintPage>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
