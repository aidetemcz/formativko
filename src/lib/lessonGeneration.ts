import type { AiResult } from "@/lib/ai";
import type { ScaleCode } from "@/constants/scales";
import type { CriterionDraft } from "@/hooks/usePlanLessons";
import type { LessonFlow } from "@/lib/lessonFlow";
import { MK_LEVEL_LABELS } from "@/lib/taxonomy";
import { lessonOutcomes } from "@/lib/outcomes";

/** Where one lesson is in the generation queue. */
export type GenerationStatus = "waiting" | "running" | "done" | "error";

export interface LessonToGenerate {
  id: string;
  title: string;
  description: string;
  rvp_outcome: string | null;
  /** From the generator (v3): theme, ŠVP outcome and textbook of the plan row. */
  topic?: string;
  svp_outcome?: string;
  textbook?: string | null;
}

export interface GenerationContext {
  subject: string;
  grade: string;
  /** Scale of the new criteria: the teacher's pedagogical model. */
  scale?: ScaleCode;
  /** Length of a lesson for prompt 06 (45 or 90). */
  minutes?: 45 | 90;
  /** Levels of the goals already generated in this plan, in order. */
  levelsSoFar?: number[];
}

export interface GoalVariant {
  teacher: string;
  pupil: string;
  level?: number | null;
  process?: string | null;
  dimension?: string | null;
  contexts?: string[];
  success_criterion?: string;
  competences?: { name: string; evidence: string }[];
}

interface GeneratedCriterion {
  teacher: string;
  pupil: string;
  scale: Record<string, string>;
  svp_variants: { need: string; text: string }[];
}

export interface GenerationDeps {
  invoke: (
    name: "formulate-goal" | "generate-criteria" | "lesson-flow" | "concepts",
    options: { body: Record<string, unknown> },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ) => Promise<AiResult<any>>;
  saveGoal: (lessonId: string, goal: GoalVariant) => Promise<string>;
  saveCriteria: (goalId: string, criteria: CriterionDraft[]) => Promise<void>;
  /** Concepts from the concept map (Matematika, Informatika); skipped when absent. */
  saveConcepts?: (lessonId: string, conceptIds: string[]) => Promise<void>;
  /** The course of the lesson (prompt 06); skipped when absent. */
  saveFlow?: (lessonId: string, flow: LessonFlow) => Promise<void>;
  /** The RVP ZV 2025 outcome Tiny picked for a lesson that had none (`previous` is what sat there, maybe an ŠVP outcome); without it no outcome is picked. */
  saveRvp?: (lessonId: string, outcome: string, previous?: string | null) => Promise<void>;
}

/** Concept chosen for a lesson, with the text the prompts get. */
export interface PickedConcept {
  id: string;
  nazev: string;
  promptText: string;
}

/**
 * A hint so a whole plan's goals climb the New Taxonomy instead of staying
 * on levels 1 and 2 (zadání v3 kap. 5.5). Difficulty comes from the knowledge
 * and its context, not from the level.
 */
export function progressionHint(levelsSoFar: number[]): string {
  if (levelsSoFar.length === 0) return "";
  const recent = levelsSoFar.slice(-4);
  const names = recent.map((l) => `${l} ${MK_LEVEL_LABELS[l] ?? ""}`.trim()).join(", ");
  return `Předchozí lekce tohoto plánu mají cíle na úrovních: ${names}. Sada cílů má napříč plánem postupovat po úrovních Nové taxonomie, ne zůstat jen na 1 a 2. Zvol úroveň, která žáky v plánu posune, pokud to téma a znalost dovolí; i mladší žáci mohou mít cíl na úrovni 5 nebo 6.`;
}

/**
 * Goal (assistant 01, first variant, with its level and process) and
 * criteria with scales (assistants 02 + 03, derived from that process)
 * for one lesson, saved as they arrive. One lesson per request pair, so a long
 * plan never hits the function time limit (zadání kap. 4.3).
 */
export async function generateLessonContent(
  lesson: LessonToGenerate,
  ctx: GenerationContext,
  deps: GenerationDeps,
): Promise<{ level: number | null }> {
  // 1. Concepts from the map (only where the map has the subject).
  let concepts: PickedConcept[] = [];
  if (deps.saveConcepts) {
    const res = await deps.invoke("concepts", {
      body: {
        subject: ctx.subject,
        grade: ctx.grade,
        rvpCodes: lesson.rvp_outcome ? [lesson.rvp_outcome] : [],
        text: [lesson.title, lesson.topic, lesson.description, lesson.svp_outcome].filter(Boolean).join(" "),
      },
    });
    // The map is a support, not a requirement: a lesson goes on without it.
    concepts = res.error ? [] : ((res.data?.concepts ?? []) as PickedConcept[]);
    if (concepts.length) await deps.saveConcepts(lesson.id, concepts.map((c) => c.id));
  }
  const conceptText = concepts.map((c) => c.promptText || c.nazev).join("\n\n");

  // 2. Goal (assistant 01). Only a coded outcome is RVP; an uncoded one is the school's ŠVP.
  const outcomes = lessonOutcomes(lesson);
  const goalRes = await deps.invoke("formulate-goal", {
    body: {
      context: [
        [lesson.title, lesson.description].filter(Boolean).join(" — "),
        lesson.topic ? `Téma plánu: ${lesson.topic}` : "",
        outcomes.svp ? `Ukončení učiva / výstup ŠVP: ${outcomes.svp}` : "",
        conceptText ? `Koncepty z mapy konceptů (opora, ne hotová pravda):\n${conceptText}` : "",
        progressionHint(ctx.levelsSoFar ?? []),
      ]
        .filter(Boolean)
        .join("\n"),
      rvpOutcome: outcomes.rvp,
      subject: ctx.subject,
      grade: ctx.grade,
      // A lesson without an outcome gets one picked from RVP ZV 2025 (teacher's decision 18. 12. 2026).
      ...(deps.saveRvp && !outcomes.rvp
        ? { pickRvp: true, rvpContext: lessonRvpText({ ...lesson, svp_outcome: outcomes.svp }) }
        : {}),
    },
  });
  if (goalRes.error) throw goalRes.error;
  if (deps.saveRvp && goalRes.data?.rvpOutcome && !outcomes.rvp) await deps.saveRvp(lesson.id, goalRes.data.rvpOutcome, lesson.rvp_outcome);
  const goal: GoalVariant | undefined = goalRes.data?.goals?.[0];
  if (!goal?.teacher) throw new Error("AI nevrátila cíl.");
  const goalId = await deps.saveGoal(lesson.id, goal);

  const critRes = await deps.invoke("generate-criteria", {
    body: {
      goal: goal.teacher,
      subject: ctx.subject,
      grade: ctx.grade,
      level: goal.level ?? null,
      process: goal.process ?? null,
      dimension: goal.dimension ?? null,
      successCriterion: goal.success_criterion ?? "",
      scale: ctx.scale ?? "jctu",
    },
  });
  if (critRes.error) throw critRes.error;
  const criteria: GeneratedCriterion[] = critRes.data?.criteria ?? [];
  if (criteria.length === 0) throw new Error("AI nevrátila kritéria.");
  await deps.saveCriteria(
    goalId,
    criteria.map((c) => ({ teacher: c.teacher, pupil: c.pupil, scale: c.scale, svp_variants: c.svp_variants ?? [] })),
  );

  // 3. Course of the lesson (prompt 06).
  if (deps.saveFlow) {
    const flowRes = await deps.invoke("lesson-flow", {
      body: {
        goal: goal.teacher,
        level: goal.level ?? null,
        process: goal.process ?? null,
        dimension: goal.dimension ?? null,
        contexts: goal.contexts ?? [],
        criteria: criteria.map((c) => c.teacher),
        subject: ctx.subject,
        grade: ctx.grade,
        minutes: ctx.minutes ?? 45,
        concepts: conceptText,
        textbook: lesson.textbook ?? "",
      },
    });
    if (flowRes.error) throw flowRes.error;
    if (flowRes.data?.flow) await deps.saveFlow(lesson.id, flowRes.data.flow as LessonFlow);
  }
  return { level: goal.level ?? null };
}

/** What the RVP pick reads about a lesson. */
export function lessonRvpText(lesson: { title: string; description?: string | null; topic?: string; svp_outcome?: string }): string {
  return [lesson.title, lesson.description, lesson.topic ? `Téma: ${lesson.topic}` : "", lesson.svp_outcome ? `Výstup ŠVP: ${lesson.svp_outcome}` : ""]
    .filter(Boolean)
    .join("\n");
}

/**
 * Work through items a few at a time, reporting each one's status. A failure
 * marks that item and moves on; the caller can run it again.
 */
export async function runQueue<T extends { id: string }>(
  items: T[],
  work: (item: T) => Promise<void>,
  onStatus: (id: string, status: GenerationStatus, error?: string) => void,
  concurrency = 2,
): Promise<void> {
  items.forEach((i) => onStatus(i.id, "waiting"));
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const item = items[next++];
      onStatus(item.id, "running");
      try {
        await work(item);
        onStatus(item.id, "done");
      } catch (e) {
        onStatus(item.id, "error", e instanceof Error ? e.message : "Neznámá chyba");
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
}
