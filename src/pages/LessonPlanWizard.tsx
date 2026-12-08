import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowDown, ArrowUp, Check, FileUp, Loader2, Plus, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { ALL, FilterSelect } from "@/components/shared/FilterSelect";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { useClasses } from "@/hooks/useClasses";
import { useSubjects } from "@/hooks/useSubjects";
import { useProfile } from "@/hooks/useProfile";
import { usePageTitle } from "@/hooks/usePageTitle";
import {
  createDraftLessons,
  setLessonConcepts,
  useFinishGeneratedLessons,
  type DraftLessonInput,
} from "@/hooks/useLessonLibrary";
import { saveLessonCriteria, saveLessonFlow, saveLessonGoal } from "@/hooks/usePlanLessons";
import { supabase } from "@/integrations/supabase/client";
import { invokeAi } from "@/lib/ai";
import { detailsFromVariant } from "@/lib/taxonomy";
import { generateLessonContent, runQueue, type GenerationStatus, type LessonToGenerate } from "@/lib/lessonGeneration";
import { buildUploadPath, createSignedUrl, EDGE_FUNCTION_URL_TTL_SECONDS } from "@/lib/storage";
import { SCHOOL_MONTHS, gradeFromClassName } from "@/constants/schoolYear";
import { cn } from "@/lib/utils";

interface SourceRow {
  month: string;
  week: string;
  topic: string;
  svp_end: string;
  textbook: string;
  keep: boolean;
}

interface SourceResult {
  kind: "tp" | "svp" | "jine";
  summary: string;
  rows: SourceRow[];
  outcomes: { text: string; rvp_code: string }[];
}

/** A source already read (e.g. a file attached on the welcome page). */
export type WizardSource = Omit<SourceResult, "rows"> & { rows: Omit<SourceRow, "keep">[]; subject?: string; grade?: string };

/** What Buddy (or another page) hands to the wizard. */
export interface WizardPrefill {
  source?: WizardSource;
  text?: string;
  fileUrl?: string;
  fileName?: string;
  subjectId?: string;
  classId?: string;
  count?: number;
  /** The months of the range to tick (else the first two with rows). */
  months?: string[];
  /** 2: the rows are ready (a plan from Buddy's assistant 07), start at "Rozsah". */
  startStep?: 2;
}

const STEPS = ["Podklad", "Rozsah", "Struktura", "Obsah", "Uložení"];
const MAP_SUBJECT = /matemat|informat/i;

function Steps({ step }: { step: number }) {
  return (
    <ol className="mb-6 flex flex-wrap gap-2 text-sm" aria-label="Kroky">
      {STEPS.map((s, i) => (
        <li
          key={s}
          aria-current={step === i + 1 ? "step" : undefined}
          className={cn(
            "rounded-full border px-3 py-1",
            step === i + 1 ? "border-primary bg-primary text-primary-foreground" : step > i + 1 ? "bg-muted" : "text-muted-foreground",
          )}
        >
          {i + 1}. {s}
        </li>
      ))}
    </ol>
  );
}

/** Start with the first two months that have rows (e.g. září a říjen). */
function firstMonths(rows: { month: string }[]): Set<string> {
  const found = new Set(rows.map((r) => r.month).filter(Boolean));
  return new Set(SCHOOL_MONTHS.filter((m) => found.has(m)).slice(0, 2));
}

function lessonsWord(n: number) {
  return n === 1 ? "lekce" : n < 5 ? "lekce" : "lekcí";
}

/**
 * Generátor lekcí z tematického plánu nebo ŠVP (zadání v3 kap. 5.5). Steps 1–3
 * are cheap (reading and splitting); step 4 fills goal, criteria, scale and
 * the course of the lesson one lesson at a time, so nothing hits the function
 * time limit. Lessons are stored as drafts and become `ready` on save.
 */
export default function LessonPlanWizard() {
  usePageTitle("Naplánovat lekce");
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const prefill = (useLocation().state ?? {}) as WizardPrefill;
  const { profile, scale } = useProfile();
  const { data: subjects = [] } = useSubjects();
  const { data: classes = [] } = useClasses();
  const finish = useFinishGeneratedLessons();

  const [step, setStep] = useState(prefill.startStep === 2 && prefill.source ? 2 : 1);
  // Step 1
  const [subjectId, setSubjectId] = useState(prefill.subjectId ?? "");
  const [classId, setClassId] = useState(prefill.classId ?? ALL);
  const [grade, setGrade] = useState("");
  const [text, setText] = useState(prefill.text ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [fileUrl, setFileUrl] = useState(prefill.fileUrl ?? "");
  const [reading, setReading] = useState(false);
  const [source, setSource] = useState<SourceResult | null>(() =>
    prefill.source ? { ...prefill.source, rows: prefill.source.rows.map((r) => ({ ...r, keep: true })) } : null,
  );
  // Step 2
  const [months, setMonths] = useState<Set<string>>(() =>
    prefill.months?.length ? new Set(prefill.months) : firstMonths(prefill.source?.rows ?? []),
  );
  const [countMode, setCountMode] = useState<"total" | "week">("total");
  const [count, setCount] = useState(String(prefill.count ?? 10));
  const [minutes, setMinutes] = useState<45 | 90>(45);
  // Step 3
  const [structuring, setStructuring] = useState(false);
  const [drafts, setDrafts] = useState<DraftLessonInput[]>([]);
  // Step 4
  const [created, setCreated] = useState<(LessonToGenerate & { title: string })[]>([]);
  const [status, setStatus] = useState<Record<string, { state: GenerationStatus; error?: string }>>({});
  const [generating, setGenerating] = useState(false);
  const levels = useRef<number[]>([]);

  // Prefill from the teacher's preferences once they arrive.
  useEffect(() => {
    if (!profile) return;
    if (!subjectId && profile.taught_subject_ids.length === 1) setSubjectId(profile.taught_subject_ids[0]);
    if (classId === ALL && !prefill.classId && profile.taught_class_ids.length === 1) setClassId(profile.taught_class_ids[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile]);

  // A source read on the welcome page names its subject and grade; match them.
  useEffect(() => {
    const named = prefill.source?.subject?.toLowerCase();
    if (subjectId || !named || subjects.length === 0) return;
    const hit = subjects.find((s) => s.name.toLowerCase() === named) ?? subjects.find((s) => named.includes(s.name.toLowerCase()));
    if (hit) setSubjectId(hit.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subjects]);
  useEffect(() => {
    const g = prefill.source?.grade;
    if (g && !grade) setGrade(/\d/.test(g) && !/ročník/.test(g) ? `${g.replace(/\D+$/, "").replace(/\.$/, "")}. ročník` : g);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cls = classes.find((c) => c.id === classId);
  const subject = subjects.find((s) => s.id === subjectId);
  useEffect(() => {
    if (cls) setGrade(gradeFromClassName(cls.name));
  }, [cls]);

  const chosenRows = useMemo(
    () => (source?.rows ?? []).filter((r) => r.keep && (months.size === 0 || !r.month || months.has(r.month))),
    [source, months],
  );
  const total =
    countMode === "total" ? Math.max(1, Number(count) || 0) : Math.max(1, (Number(count) || 0) * Math.max(1, chosenRows.length));

  // ── Step 1 ──────────────────────────────────────────────────────────────
  const readSource = async () => {
    if (!subject) {
      toast({ title: "Vyberte předmět", variant: "destructive" });
      return;
    }
    setReading(true);
    try {
      let url = fileUrl;
      if (file && user) {
        const path = buildUploadPath(user.id, file.name);
        const { error } = await supabase.storage.from("course-files").upload(path, file, { contentType: file.type || undefined });
        if (error) throw error;
        url = (await createSignedUrl("course-files", path, EDGE_FUNCTION_URL_TTL_SECONDS)) ?? "";
        setFileUrl(url);
      }
      if (!text.trim() && !url) throw new Error("Vložte text, nebo nahrajte soubor.");
      const { data, error } = await invokeAi<Omit<SourceResult, "rows"> & { rows: Omit<SourceRow, "keep">[] }>("plan-rows", {
        body: { mode: "source", text: url ? "" : text, fileUrl: url, subject: subject.name, grade },
      });
      if (error) throw error;
      const rows = (data?.rows ?? []).map((r) => ({ ...r, keep: true }));
      if (rows.length === 0) throw new Error("V podkladu se nepodařilo najít žádná témata ani učivo.");
      setSource({ kind: data!.kind, summary: data!.summary, rows, outcomes: data!.outcomes ?? [] });
      setMonths(firstMonths(rows));
    } catch (e) {
      toast({ title: "Podklad se nepodařilo přečíst", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    } finally {
      setReading(false);
    }
  };

  // ── Step 3 ──────────────────────────────────────────────────────────────
  const structure = async () => {
    setStructuring(true);
    const { data, error } = await invokeAi<{ lessons: DraftLessonInput[] }>("plan-rows", {
      body: {
        mode: "structure",
        subject: subject?.name,
        grade,
        count: total,
        minutes,
        rows: chosenRows.map(({ keep: _keep, ...r }) => r),
        outcomes: source?.kind === "svp" ? source.outcomes : [],
      },
    });
    setStructuring(false);
    if (error || !data?.lessons?.length) {
      toast({ title: "Lekce se nepodařilo rozvrhnout", description: error?.message, variant: "destructive" });
      return;
    }
    setDrafts(data.lessons);
    setStep(3);
  };

  const updateDraft = (i: number, patch: Partial<DraftLessonInput>) =>
    setDrafts((prev) => prev.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const move = (i: number, by: number) =>
    setDrafts((prev) => {
      const next = [...prev];
      const [x] = next.splice(i, 1);
      next.splice(Math.max(0, Math.min(next.length, i + by)), 0, x);
      return next;
    });

  // ── Step 4 ──────────────────────────────────────────────────────────────
  const generate = async (items: (LessonToGenerate & { title: string })[]) => {
    if (!user) return;
    setGenerating(true);
    const ctx = {
      subject: subject?.name ?? "",
      grade,
      scale,
      minutes,
      get levelsSoFar() {
        return levels.current;
      },
    };
    const useMap = MAP_SUBJECT.test(subject?.name ?? "");
    await runQueue(
      items,
      async (lesson) => {
        const { level } = await generateLessonContent(lesson, ctx, {
          invoke: invokeAi,
          saveGoal: (lessonId, goal) =>
            saveLessonGoal(user.id, {
              lesson: { id: lessonId, class_id: null, subject_id: subjectId || null, course_id: null, courses: null },
              goalId: null,
              teacher: goal.teacher,
              pupil: goal.pupil,
              details: detailsFromVariant(goal),
            }),
          saveCriteria: (goalId, criteria) => saveLessonCriteria({ goalId, existingIds: [], criteria, levelScale: scale }),
          saveConcepts: useMap ? setLessonConcepts : undefined,
          saveFlow: saveLessonFlow,
        });
        if (level) levels.current = [...levels.current, level];
      },
      (id, state, error) => setStatus((prev) => ({ ...prev, [id]: { state, error } })),
    );
    setGenerating(false);
    queryClient.invalidateQueries({ queryKey: ["lesson_library"] });
  };

  const startContent = async () => {
    if (!user) return;
    try {
      const rows = await createDraftLessons(user.id, subjectId || null, drafts.filter((d) => d.title.trim()));
      const items = rows.map((r) => ({
        id: r.id,
        title: r.title,
        description: r.description ?? "",
        rvp_outcome: r.rvp_outcome,
        topic: r.topic,
        svp_outcome: r.svp_outcome,
        textbook: r.textbook,
      }));
      setCreated(items);
      setStep(4);
      levels.current = [];
      await generate(items);
    } catch (e) {
      toast({ title: "Lekce se nepodařilo založit", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  const failed = created.filter((l) => status[l.id]?.state === "error");
  const done = created.filter((l) => status[l.id]?.state === "done").length;

  // ── Step 5 ──────────────────────────────────────────────────────────────
  const save = async (withClass: boolean) => {
    try {
      await finish.mutateAsync({ lessonIds: created.map((l) => l.id), classId: withClass && cls ? cls.id : null });
      toast({ title: withClass && cls ? `Lekce jsou v knihovně a v plánu třídy ${cls.name}` : "Lekce jsou v knihovně" });
      navigate(withClass && cls ? `/lekce?trida=${cls.id}` : "/lekce");
    } catch (e) {
      toast({ title: "Lekce se nepodařilo uložit", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  return (
    <AppLayout>
      <div className="mx-auto max-w-5xl pb-12">
        <PageHeader
          breadcrumbs={[{ label: "Lekce", href: "/lekce" }, { label: "Naplánovat lekce" }]}
          title="Naplánovat lekce"
          help="Z tematického plánu nebo své části ŠVP navrhne Buddy lekce: cíl podle Nové taxonomie, jedno kritérium se škálou a průběh hodiny. U matematiky a informatiky se opře o mapu konceptů. Všechno pak upravíte."
        />
        <Steps step={step} />

        {step === 1 && (
          <Card>
            <CardHeader>
              <CardTitle>Podklad</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <Label className="mb-1.5 block">Předmět</Label>
                  <FilterSelect
                    label="Předmět"
                    value={subjectId || ALL}
                    onChange={(v) => setSubjectId(v === ALL ? "" : v)}
                    allLabel="Vyberte předmět"
                    options={subjects.map((s) => ({ value: s.id, label: s.name }))}
                    className=""
                  />
                </div>
                <div>
                  <Label className="mb-1.5 block">Třída (nepovinné)</Label>
                  <FilterSelect
                    label="Třída"
                    value={classId}
                    onChange={setClassId}
                    allLabel="Zatím bez třídy"
                    options={classes.map((c) => ({ value: c.id, label: c.name }))}
                    className=""
                  />
                </div>
                <div>
                  <Label htmlFor="wizard-grade" className="mb-1.5 block">
                    Ročník
                  </Label>
                  <Input id="wizard-grade" value={grade} placeholder="např. 1. ročník" onChange={(e) => setGrade(e.target.value)} />
                </div>
              </div>
              <div>
                <Label htmlFor="wizard-text" className="mb-1.5 block">
                  Tematický plán nebo vaše část ŠVP
                </Label>
                <Textarea
                  id="wizard-text"
                  className="min-h-[8rem]"
                  placeholder="Vložte text, nebo níž nahrajte soubor (Excel, CSV, Word, PDF, fotka)."
                  value={text}
                  disabled={!!file || !!fileUrl}
                  onChange={(e) => setText(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button asChild variant="outline" size="sm">
                  <label className="cursor-pointer">
                    <FileUp />
                    {file ? file.name : prefill.fileName ?? "Nahrát soubor"}
                    <input
                      type="file"
                      className="hidden"
                      accept=".xlsx,.csv,.docx,.txt,application/pdf,image/*"
                      onChange={(e) => {
                        setFile(e.target.files?.[0] ?? null);
                        setFileUrl("");
                      }}
                    />
                  </label>
                </Button>
                {(file || fileUrl) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setFile(null);
                      setFileUrl("");
                    }}
                  >
                    Odebrat soubor
                  </Button>
                )}
                <Button className="ml-auto" variant="brand" onClick={readSource} disabled={reading}>
                  {reading ? <Loader2 className="animate-spin" /> : <Sparkles />}
                  Přečíst podklad
                </Button>
              </div>

              {source && (
                <div className="space-y-3 border-t pt-4">
                  <p className="text-sm">
                    <Badge variant="secondary" className="mr-2">
                      {source.kind === "tp" ? "Tematický plán" : source.kind === "svp" ? "ŠVP" : "Podklad"}
                    </Badge>
                    {source.summary}
                  </p>
                  {source.outcomes.length > 0 && (
                    <details className="text-sm">
                      <summary className="cursor-pointer text-muted-foreground">Výstupy ŠVP ({source.outcomes.length})</summary>
                      <ul className="mt-1 list-disc pl-5">
                        {source.outcomes.map((o, i) => (
                          <li key={i}>
                            {o.rvp_code && <span className="font-medium">{o.rvp_code} </span>}
                            {o.text}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  <div className="max-h-80 overflow-y-auto rounded-lg border">
                    <table className="w-full text-sm">
                      <tbody>
                        {source.rows.map((r, i) => (
                          <tr key={i} className="border-b last:border-0">
                            <td className="w-8 p-2 align-top">
                              <Checkbox
                                aria-label={`Použít: ${r.topic}`}
                                checked={r.keep}
                                onCheckedChange={(v) =>
                                  setSource((s) => s && { ...s, rows: s.rows.map((x, j) => (j === i ? { ...x, keep: v === true } : x)) })
                                }
                              />
                            </td>
                            <td className="whitespace-nowrap p-2 align-top text-muted-foreground">
                              {[r.month, r.week && `${r.week}. týden`].filter(Boolean).join(" · ")}
                            </td>
                            <td className="p-2 align-top">
                              {r.topic}
                              {r.svp_end && <span className="block text-xs text-muted-foreground">ŠVP: {r.svp_end}</span>}
                            </td>
                            <td className="p-2 align-top text-xs text-muted-foreground">{r.textbook}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex justify-end">
                    <Button onClick={() => setStep(2)}>Pokračovat</Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {step === 2 && source && (
          <Card>
            <CardHeader>
              <CardTitle>Rozsah</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              {source.rows.some((r) => r.month) && (
                <div>
                  <p className="mb-1.5 text-sm font-medium">Období</p>
                  <div className="flex flex-wrap gap-2">
                    {SCHOOL_MONTHS.filter((m) => source.rows.some((r) => r.month === m)).map((m) => (
                      <Button
                        key={m}
                        size="sm"
                        variant={months.has(m) ? "default" : "outline"}
                        aria-pressed={months.has(m)}
                        onClick={() =>
                          setMonths((prev) => {
                            const next = new Set(prev);
                            if (next.has(m)) next.delete(m);
                            else next.add(m);
                            return next;
                          })
                        }
                      >
                        {m}
                      </Button>
                    ))}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Vybráno {chosenRows.length} {chosenRows.length === 1 ? "řádek" : chosenRows.length < 5 ? "řádky" : "řádků"} podkladu.
                  </p>
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="mb-1.5 text-sm font-medium">Počet lekcí</p>
                  <div className="flex items-center gap-2">
                    <Input
                      aria-label="Počet lekcí"
                      className="w-24"
                      inputMode="numeric"
                      value={count}
                      onChange={(e) => setCount(e.target.value.replace(/\D/g, ""))}
                    />
                    <div className="flex gap-1">
                      {(
                        [
                          ["total", "celkem"],
                          ["week", "za týden"],
                        ] as const
                      ).map(([v, l]) => (
                        <Button key={v} size="sm" variant={countMode === v ? "default" : "outline"} aria-pressed={countMode === v} onClick={() => setCountMode(v)}>
                          {l}
                        </Button>
                      ))}
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Vznikne {total} {lessonsWord(total)}.
                  </p>
                </div>
                <div>
                  <p className="mb-1.5 text-sm font-medium">Délka hodiny</p>
                  <div className="flex gap-1">
                    {([45, 90] as const).map((m) => (
                      <Button key={m} size="sm" variant={minutes === m ? "default" : "outline"} aria-pressed={minutes === m} onClick={() => setMinutes(m)}>
                        {m === 45 ? "45 minut" : "Dvouhodinovka"}
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="flex justify-between">
                <Button variant="ghost" onClick={() => setStep(1)}>
                  Zpět
                </Button>
                <Button variant="brand" onClick={structure} disabled={structuring || chosenRows.length === 0}>
                  {structuring ? <Loader2 className="animate-spin" /> : <Sparkles />}
                  Rozvrhnout lekce
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {step === 3 && (
          <Card>
            <CardHeader>
              <CardTitle>Struktura</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Upravte názvy, pořadí a témata. Cíle, kritéria a průběh hodiny vzniknou v dalším kroku.
              </p>
              <ol className="space-y-2">
                {drafts.map((d, i) => (
                  <li key={i} className="flex items-start gap-2 rounded-lg border p-2">
                    <span className="w-6 pt-2 text-right text-sm text-muted-foreground">{i + 1}.</span>
                    <div className="grid flex-1 gap-2 sm:grid-cols-[2fr_1fr_7rem]">
                      <Input aria-label={`Název lekce ${i + 1}`} value={d.title} onChange={(e) => updateDraft(i, { title: e.target.value })} />
                      <Input aria-label={`Téma lekce ${i + 1}`} placeholder="Téma" value={d.topic} onChange={(e) => updateDraft(i, { topic: e.target.value })} />
                      <Input
                        aria-label={`Měsíc lekce ${i + 1}`}
                        placeholder="Měsíc"
                        value={d.month ?? ""}
                        onChange={(e) => updateDraft(i, { month: e.target.value })}
                      />
                      {d.description && <p className="text-xs text-muted-foreground sm:col-span-3">{d.description}</p>}
                    </div>
                    <div className="flex shrink-0 flex-col">
                      <Button size="icon" variant="ghost" aria-label="Posunout výš" disabled={i === 0} onClick={() => move(i, -1)}>
                        <ArrowUp />
                      </Button>
                      <Button size="icon" variant="ghost" aria-label="Posunout níž" disabled={i === drafts.length - 1} onClick={() => move(i, 1)}>
                        <ArrowDown />
                      </Button>
                    </div>
                    <Button size="icon" variant="ghost" aria-label={`Smazat lekci ${i + 1}`} onClick={() => setDrafts((p) => p.filter((_, j) => j !== i))}>
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ol>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setDrafts((p) => [
                    ...p,
                    { title: "", topic: p.at(-1)?.topic ?? "", month: p.at(-1)?.month ?? "", week: "", description: "", svp_outcome: "", rvp_outcome: "", textbook: "" },
                  ])
                }
              >
                <Plus />
                Přidat lekci
              </Button>
              <div className="flex justify-between">
                <Button variant="ghost" onClick={() => setStep(2)}>
                  Zpět
                </Button>
                <Button variant="brand" onClick={startContent} disabled={drafts.filter((d) => d.title.trim()).length === 0}>
                  <Sparkles />
                  Vytvořit obsah {drafts.length} {lessonsWord(drafts.length)}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {(step === 4 || step === 5) && (
          <Card>
            <CardHeader>
              <CardTitle>{step === 4 ? "Obsah lekcí" : "Kontrola a uložení"}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">
                {generating
                  ? `Připravuji lekce po jedné: cíl, kritérium se škálou a průběh hodiny. Hotovo ${done} z ${created.length}. Stránku nezavírejte.`
                  : `Hotovo ${done} z ${created.length}. Klikem lekci otevřete a upravíte. Lekce jsou zatím návrhy; uložením je přidáte do knihovny.`}
              </p>
              <ol className="divide-y rounded-lg border">
                {created.map((l, i) => {
                  const s = status[l.id];
                  return (
                    <li key={l.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                      <span className="w-6 text-right text-muted-foreground">{i + 1}.</span>
                      <Link to={`/lekce/${l.id}`} target="_blank" className="flex-1 hover:underline">
                        {l.title}
                      </Link>
                      {s?.state === "running" && <Loader2 className="h-4 w-4 animate-spin text-brand-strong" aria-label="Připravuji" />}
                      {s?.state === "waiting" && <span className="text-xs text-muted-foreground">Čeká</span>}
                      {s?.state === "done" && <Check className="h-4 w-4 text-brand-strong" aria-label="Hotovo" />}
                      {s?.state === "error" && (
                        <span className="inline-flex items-center gap-2 text-xs">
                          <span className="text-destructive" title={s.error}>
                            Chyba
                          </span>
                          <Button size="sm" variant="ghost" onClick={() => generate([l])} disabled={generating}>
                            <RotateCcw />
                            Zkusit znovu
                          </Button>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
              {!generating && (
                <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
                  {failed.length > 0 && (
                    <Button variant="outline" onClick={() => generate(failed)}>
                      <RotateCcw />
                      Dopsat chybějící ({failed.length})
                    </Button>
                  )}
                  <Button variant={cls ? "outline" : "default"} onClick={() => save(false)} disabled={finish.isPending}>
                    Uložit do knihovny
                  </Button>
                  {cls && (
                    <Button onClick={() => save(true)} disabled={finish.isPending}>
                      {finish.isPending && <Loader2 className="animate-spin" />}
                      Uložit a přiřadit třídě {cls.name}
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </AppLayout>
  );
}
