import { useEffect, useState } from "react";
import { Check, ClipboardCheck, HelpCircle, Loader2, Pencil, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { invokeAi } from "@/lib/ai";
import { lessonScale, saveLessonCriteria, useSaveLessonGoal, useUpdateLessonInfo, type LessonDetail } from "@/hooks/usePlanLessons";
import { useProfile } from "@/hooks/useProfile";
import { lessonOutcomes } from "@/lib/outcomes";
import { useQueryClient } from "@tanstack/react-query";
import { gradeFromClassName } from "@/constants/schoolYear";
import {
  EMPTY_GOAL_DETAILS,
  MK_LEVEL_HELP,
  MK_LEVEL_LABELS,
  detailsFromVariant,
  taxonomyLabel,
  type GoalDetails,
} from "@/lib/taxonomy";

interface GoalVariant {
  teacher: string;
  pupil: string;
  level: number | null;
  process: string | null;
  dimension: string | null;
  contexts: string[];
  success_criterion: string;
  competences: { name: string; evidence: string }[];
  why: string;
}

interface GoalCheck {
  level: number | null;
  process: string | null;
  dimension: string | null;
  estimate: boolean;
  verdict: "bez-uprav" | "upravit" | "rozdelit";
  issues: string[];
  suggestions: { teacher: string; pupil: string; level: number | null; process: string | null; dimension: string | null }[];
  note: string;
}

/** "Úroveň 3 · porovnávání · deklarativní znalosti" with what the level means. */
export function TaxonomyChip({ level, process, dimension, estimate }: { level: number | null; process: string | null; dimension: string | null; estimate?: boolean }) {
  const label = taxonomyLabel({ level, process, dimension });
  if (!label || !level) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-0.5 text-xs text-brand-strong hover:bg-brand-soft/70">
          {label}
          {estimate && " (odhad)"}
          <HelpCircle className="h-3 w-3" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-80 text-sm">
        <p className="font-medium">
          Úroveň {level}: {MK_LEVEL_LABELS[level]}
        </p>
        <p className="mt-1 text-muted-foreground">{MK_LEVEL_HELP[level]}</p>
        <p className="mt-2 text-xs text-muted-foreground">
          Nová taxonomie vzdělávacích cílů (Marzano a Kendall). Úroveň neříká, jak je cíl těžký, ale kolik vědomé kontroly žák potřebuje; obtížnost určuje složitost znalosti a kontextu.
        </p>
      </PopoverContent>
    </Popover>
  );
}

function GoalCheckResult({ check, onUse }: { check: GoalCheck; onUse: (s: GoalCheck["suggestions"][number]) => void }) {
  return (
    <div className="space-y-2 rounded-lg border border-brand/30 bg-brand-soft/40 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">
          {check.verdict === "bez-uprav" ? "Cíl prošel kontrolou" : check.verdict === "rozdelit" ? "Cíl je lepší rozdělit" : "Cíl by šel zpřesnit"}
        </span>
        <TaxonomyChip level={check.level} process={check.process} dimension={check.dimension} estimate={check.estimate} />
      </div>
      {check.issues.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5">
          {check.issues.map((i, n) => (
            <li key={n}>{i}</li>
          ))}
        </ul>
      )}
      {check.note && <p className="text-muted-foreground">{check.note}</p>}
      {check.suggestions.map((s, n) => (
        <div key={n} className="flex flex-wrap items-start gap-2 rounded-md bg-card p-2">
          <div className="min-w-0 flex-1">
            <p>{s.teacher}</p>
            {s.pupil && <p className="text-muted-foreground">{s.pupil}</p>}
            <div className="mt-1">
              <TaxonomyChip level={s.level} process={s.process} dimension={s.dimension} />
            </div>
          </div>
          <Button size="sm" variant="outline" onClick={() => onUse(s)}>
            Použít
          </Button>
        </div>
      ))}
    </div>
  );
}

/**
 * The lesson's one goal (rozhodnutí 8.1) by assistant 01: for the teacher and
 * for the pupils, with its level, process and dimension of the New Taxonomy,
 * two learning contexts, the success criterion and the competences it
 * develops. The teacher writes it, asks for three variants, or has their own
 * goal checked against the Key.
 */
export function GoalEditor({ lesson }: { lesson: LessonDetail }) {
  const { toast } = useToast();
  const saveGoal = useSaveLessonGoal();
  const updateLesson = useUpdateLessonInfo();
  const queryClient = useQueryClient();
  const { scale: teacherScale } = useProfile();
  const [criterionBusy, setCriterionBusy] = useState(false);
  const goal = lesson.goal;
  const subject = lesson.courses?.subjects?.name;
  const grade = gradeFromClassName(lesson.courses?.classes);

  const [editing, setEditing] = useState(!goal);
  const [teacher, setTeacher] = useState(goal?.title ?? "");
  const [pupil, setPupil] = useState(goal?.pupil_text ?? "");
  const [details, setDetails] = useState<GoalDetails>(goal ?? EMPTY_GOAL_DETAILS);
  const [context, setContext] = useState(lesson.description || lesson.title);
  // Only a coded outcome is RVP; an uncoded one came from the school's plan and is ŠVP.
  const outcomes = lessonOutcomes(lesson);
  const [rvpOutcome, setRvpOutcome] = useState(outcomes.rvp);
  const [svpOutcome, setSvpOutcome] = useState(outcomes.svp);
  const [pickingRvp, setPickingRvp] = useState(false);
  const [competences, setCompetences] = useState("");
  // "tiny" lets the model pick, else the level 1–6 of the New Taxonomy.
  const [level, setLevel] = useState("tiny");
  const [variants, setVariants] = useState<GoalVariant[]>([]);
  const [check, setCheck] = useState<GoalCheck | null>(null);
  const [asking, setAsking] = useState(false);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    setTeacher(goal?.title ?? "");
    setPupil(goal?.pupil_text ?? "");
    setDetails(goal ?? EMPTY_GOAL_DETAILS);
    setEditing(!goal);
    setCheck(null);
  }, [goal]);
  useEffect(() => {
    const o = lessonOutcomes({ rvp_outcome: lesson.rvp_outcome, svp_outcome: lesson.svp_outcome });
    setRvpOutcome(o.rvp);
    setSvpOutcome(o.svp);
  }, [lesson.rvp_outcome, lesson.svp_outcome]);

  const suggest = async () => {
    setAsking(true);
    const { data, error } = await invokeAi<{ goals: GoalVariant[]; rvpOutcome?: string }>("formulate-goal", {
      body: {
        context: [context, svpOutcome.trim() ? `Výstup ŠVP: ${svpOutcome.trim()}` : ""].filter(Boolean).join("\n"),
        rvpOutcome,
        competences,
        subject,
        grade,
        level: level === "tiny" ? null : Number(level),
        pickRvp: true,
      },
    });
    setAsking(false);
    if (error) {
      toast({ title: "Cíl se nepodařilo navrhnout", description: error.message, variant: "destructive" });
      return;
    }
    setVariants(data?.goals ?? []);
    // Tiny picked the RVP outcome for an empty field: show it and keep it on the lesson.
    if (data?.rvpOutcome && !rvpOutcome.trim()) {
      setRvpOutcome(data.rvpOutcome);
      if (!outcomes.rvp) updateLesson.mutate({ id: lesson.id, rvp_outcome: data.rvpOutcome, svp_outcome: svpOutcome.trim() || null });
    }
  };

  const runCheck = async (text: string) => {
    if (!text.trim()) return;
    setChecking(true);
    const { data, error } = await invokeAi<GoalCheck>("formulate-goal", { body: { mode: "check", goal: text, subject, grade } });
    setChecking(false);
    if (error) {
      toast({ title: "Cíl se nepodařilo zkontrolovat", description: error.message, variant: "destructive" });
      return;
    }
    setCheck(data);
  };

  const pick = (v: GoalVariant) => {
    setTeacher(v.teacher);
    setPupil(v.pupil);
    setDetails(detailsFromVariant(v));
  };

  const persist = async (next: { teacher: string; pupil: string; details: GoalDetails }) => {
    if (!next.teacher.trim()) {
      toast({ title: "Napište cíl pro učitele", variant: "destructive" });
      return;
    }
    try {
      const goalId = await saveGoal.mutateAsync({ lesson, goalId: goal?.id ?? null, teacher: next.teacher.trim(), pupil: next.pupil.trim(), details: next.details });
      setVariants([]);
      setCheck(null);
      setEditing(false);
      toast({ title: "Cíl uložen" });
      // The outcomes the teacher typed or changed in the form.
      if ((rvpOutcome.trim() || null) !== (lesson.rvp_outcome?.trim() || null) || (svpOutcome.trim() || null) !== (lesson.svp_outcome?.trim() || null)) {
        updateLesson.mutate({ id: lesson.id, rvp_outcome: rvpOutcome.trim() || null, svp_outcome: svpOutcome.trim() || null });
      }
      if (lesson.criteria.length === 0) await writeCriterion(goalId, next.teacher.trim(), next.details);
    } catch (e) {
      toast({ title: "Cíl se nepodařilo uložit", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  /**
   * The lesson's criterion with its scale, written from the goal and its
   * "Kritérium hodnocení" (teacher's decision 18. 12. 2026: the teacher no
   * longer edits criteria; prints, levels and individualizations still hang
   * on this one criterion, and each pupil's version comes from their needs).
   */
  const writeCriterion = async (goalId: string, teacherGoal: string, d: GoalDetails) => {
    setCriterionBusy(true);
    const levelScale = lessonScale(lesson.criteria, teacherScale);
    const { data, error } = await invokeAi<{ criteria?: { teacher: string; pupil: string; scale: Record<string, string>; svp_variants?: unknown[] }[] }>(
      "generate-criteria",
      {
        body: {
          goal: teacherGoal,
          level: d.mk_level,
          process: d.mk_process,
          dimension: d.mk_dimension,
          successCriterion: d.success_criterion,
          scale: levelScale,
          grade,
          subject,
        },
      },
    );
    const criterion = (data?.criteria ?? []).find((c) => c.teacher?.trim());
    try {
      if (error || !criterion) throw new Error(error?.message ?? "Tiny kritérium nenapsal.");
      await saveLessonCriteria({
        goalId,
        existingIds: [],
        levelScale,
        criteria: [{ teacher: criterion.teacher, pupil: criterion.pupil, scale: criterion.scale, svp_variants: (criterion.svp_variants ?? []) as never }],
      });
      queryClient.invalidateQueries({ queryKey: ["lesson_detail", lesson.id] });
    } catch (e) {
      toast({ title: "Škálu ke kritériu se nepodařilo připravit", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    } finally {
      setCriterionBusy(false);
    }
  };

  const useSuggestion = (s: GoalCheck["suggestions"][number]) => {
    const next = {
      teacher: s.teacher,
      pupil: s.pupil || pupil,
      details: { ...details, mk_level: s.level, mk_process: s.process, mk_dimension: s.dimension },
    };
    if (editing) {
      setTeacher(next.teacher);
      setPupil(next.pupil);
      setDetails(next.details);
      setCheck(null);
    } else {
      persist(next);
    }
  };

  /** Pick only the RVP outcome for a lesson that has a goal (the view's "Vybrat výstup z RVP"). */
  const pickRvpOnly = async () => {
    setPickingRvp(true);
    const { data, error } = await invokeAi<{ rvpOutcome?: string }>("formulate-goal", {
      body: {
        mode: "rvp",
        lesson: [lesson.title, lesson.description, goal?.title, outcomes.svp ? `Výstup ŠVP: ${outcomes.svp}` : ""].filter(Boolean).join("\n"),
        subject,
        grade,
      },
    });
    setPickingRvp(false);
    if (error || !data?.rvpOutcome) {
      toast({ title: "Výstup z RVP se nepodařilo najít", description: error?.message ?? "Zkuste ho vložit ručně v úpravě cíle.", variant: "destructive" });
      return;
    }
    setRvpOutcome(data.rvpOutcome);
    updateLesson.mutate({ id: lesson.id, rvp_outcome: data.rvpOutcome, svp_outcome: outcomes.svp || null });
  };

  const adoptCheckedTaxonomy = () => {
    if (!check || check.verdict !== "bez-uprav") return;
    persist({ teacher, pupil, details: { ...details, mk_level: check.level, mk_process: check.process, mk_dimension: check.dimension } });
  };

  if (goal && !editing) {
    return (
      <div className="space-y-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Pro učitele</p>
            <TaxonomyChip level={goal.mk_level} process={goal.mk_process} dimension={goal.mk_dimension} />
          </div>
          <p className="mt-1">{goal.title}</p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Pro žáky</p>
          <p className="mt-1">{goal.pupil_text || <span className="text-muted-foreground">Zatím chybí.</span>}</p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Výstup z RVP ZV 2025</p>
          {outcomes.rvp ? (
            <p className="mt-1 text-sm">{outcomes.rvp}</p>
          ) : (
            <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
              Zatím není vybraný.
              <Button size="sm" variant="outline" onClick={pickRvpOnly} disabled={pickingRvp}>
                {pickingRvp ? <Loader2 className="animate-spin" /> : <Sparkles />}
                {pickingRvp ? "Hledám v RVP…" : "Vybrat výstup z RVP"}
              </Button>
            </div>
          )}
        </div>
        {outcomes.svp && (
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Výstup ze ŠVP</p>
            <p className="mt-1 text-sm">{outcomes.svp}</p>
          </div>
        )}
        {goal.success_criterion && (
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Kritérium hodnocení</p>
            <p className="mt-1 text-sm">{goal.success_criterion}</p>
          </div>
        )}
        {goal.learning_contexts.length > 0 && (
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Kontext učení (nápady)</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
              {goal.learning_contexts.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          </div>
        )}
        {goal.competences.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {goal.competences.map((c, i) => (
              <Badge key={i} variant="outline" title={c.evidence}>
                {c.name}
              </Badge>
            ))}
          </div>
        )}
        {lesson.criteria.length === 0 && (
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            {criterionBusy ? "Připravuji škálu ke kritériu hodnocení…" : "Ke kritériu hodnocení zatím chybí škála pro arch, propustky a úrovně žáků."}
            {!criterionBusy && (
              <Button size="sm" variant="outline" onClick={() => writeCriterion(goal.id, goal.title, goal)}>
                <Sparkles />
                Připravit škálu
              </Button>
            )}
          </div>
        )}
        {check && <GoalCheckResult check={check} onUse={useSuggestion} />}
        {check?.verdict === "bez-uprav" && !goal.mk_level && (
          <Button size="sm" variant="outline" onClick={adoptCheckedTaxonomy}>
            Uložit úroveň k cíli
          </Button>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            <Pencil />
            Upravit cíl, kritérium a kontext
          </Button>
          <Button variant="outline" size="sm" onClick={() => runCheck(goal.title)} disabled={checking}>
            {checking ? <Loader2 className="animate-spin" /> : <ClipboardCheck />}
            Zkontrolovat cíl
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="grid gap-x-6 gap-y-7 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label htmlFor="goal-context">Téma: co se žáci učí</Label>
          <Textarea id="goal-context" className="mt-2.5 min-h-[60px]" value={context} onChange={(e) => setContext(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="goal-rvp">Výstup z RVP ZV 2025</Label>
          <Textarea
            id="goal-rvp"
            className="mt-2.5"
            placeholder="Doplní ho Tiny při navržení cíle, i s kódem"
            value={rvpOutcome}
            onChange={(e) => setRvpOutcome(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="goal-svp">Výstup ze ŠVP (nepovinné)</Label>
          <Textarea
            id="goal-svp"
            className="mt-2.5"
            placeholder="Výstup ze školního vzdělávacího programu, pokud ho máte"
            value={svpOutcome}
            onChange={(e) => setSvpOutcome(e.target.value)}
          />
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="goal-competences">Rozvíjené kompetence (nepovinné)</Label>
          <Input id="goal-competences" className="mt-2.5" placeholder="např. k učení, komunikační" value={competences} onChange={(e) => setCompetences(e.target.value)} />
        </div>
        <div className="space-y-3 sm:col-span-2">
          <Label id="goal-level">Kognitivní úroveň</Label>
          <RadioGroup aria-labelledby="goal-level" value={level} onValueChange={setLevel} className="flex flex-wrap gap-x-7 gap-y-3">
            {[["tiny", "Navrhne Tiny"], ...Object.entries(MK_LEVEL_LABELS)].map(([value, label]) => (
              <label key={value} className="flex cursor-pointer items-center gap-2 text-sm" title={value === "tiny" ? undefined : MK_LEVEL_HELP[Number(value)]}>
                <RadioGroupItem value={value} />
                {label}
              </label>
            ))}
          </RadioGroup>
        </div>
      </div>
      <Button variant="brand" className="self-start" onClick={suggest} disabled={asking || (!context.trim() && !rvpOutcome.trim())}>
        {asking ? <Loader2 className="animate-spin" /> : <Sparkles />}
        {asking && !rvpOutcome.trim() ? "Hledám výstup v RVP a navrhuji cíl…" : "Navrhnout cíl"}
      </Button>

      {variants.length > 0 && (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Vyberte variantu, kterou pak můžete upravit:</p>
          {variants.map((v, i) => (
            <button
              key={i}
              type="button"
              onClick={() => pick(v)}
              className={`w-full rounded-lg border p-3 text-left text-sm transition-colors hover:border-brand ${
                teacher === v.teacher ? "border-brand bg-brand-soft/50" : "bg-card"
              }`}
            >
              <span className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1">{v.teacher}</span>
                <TaxonomyChip level={v.level} process={v.process} dimension={v.dimension} />
              </span>
              <span className="mt-1 block text-muted-foreground">{v.pupil}</span>
              {v.success_criterion && <span className="mt-1 block text-xs text-muted-foreground">Kritérium hodnocení: {v.success_criterion}</span>}
              {v.why && <span className="mt-1 block text-xs text-muted-foreground">{v.why}</span>}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor="goal-teacher">Cíl pro učitele</Label>
            <TaxonomyChip level={details.mk_level} process={details.mk_process} dimension={details.mk_dimension} />
          </div>
          <Textarea
            id="goal-teacher"
            className="mt-2.5 min-h-[70px]"
            placeholder="Žák + sloveso + znalost, např. Žák porovná…"
            value={teacher}
            onChange={(e) => setTeacher(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="goal-pupil">Cíl pro žáky</Label>
          <Textarea id="goal-pupil" className="mt-2.5 min-h-[50px]" placeholder="Např. Porovnám dvě rostliny podle tří znaků." value={pupil} onChange={(e) => setPupil(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="goal-success">Kritérium hodnocení</Label>
          <Textarea
            id="goal-success"
            className="mt-2.5"
            placeholder="Podle čeho poznáte, že žák cíl splnil."
            value={details.success_criterion}
            onChange={(e) => setDetails((d) => ({ ...d, success_criterion: e.target.value }))}
          />
        </div>
        <div className="space-y-3">
          <Label>Kontext učení</Label>
          <p className="text-sm text-muted-foreground">Tři nápady, ve které situaci žáci cíl naplní. Podle nich Tiny navrhuje průběh hodiny; přepište je, jak potřebujete.</p>
          {[0, 1, 2].map((i) => (
            <Textarea
              key={i}
              aria-label={`Kontext učení ${i + 1}`}
              placeholder={`Nápad ${i + 1}`}
              value={details.learning_contexts[i] ?? ""}
              onChange={(e) =>
                setDetails((d) => {
                  const next = [0, 1, 2].map((j) => d.learning_contexts[j] ?? "");
                  next[i] = e.target.value;
                  return { ...d, learning_contexts: next };
                })
              }
            />
          ))}
        </div>
        {check && <GoalCheckResult check={check} onUse={useSuggestion} />}
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => persist({ teacher, pupil, details: { ...details, learning_contexts: details.learning_contexts.map((c) => c.trim()).filter(Boolean) } })}
            disabled={saveGoal.isPending}
          >
            {saveGoal.isPending ? <Loader2 className="animate-spin" /> : <Check />}
            Uložit cíl
          </Button>
          <Button variant="outline" onClick={() => runCheck(teacher)} disabled={checking || !teacher.trim()}>
            {checking ? <Loader2 className="animate-spin" /> : <ClipboardCheck />}
            Zkontrolovat cíl
          </Button>
          {goal && (
            <Button variant="ghost" onClick={() => setEditing(false)}>
              Zrušit
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
