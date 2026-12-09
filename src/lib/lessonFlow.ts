/**
 * The course of a lesson (prompt 06, zadání v3 kap. 5.5), stored in
 * `lessons.materials.lesson_flow`.
 */
export type FlowModel = "eur" | "5e" | "merrill";

export const FLOW_MODEL_LABELS: Record<FlowModel, string> = {
  eur: "E-U-R",
  "5e": "5E",
  merrill: "Merrillovy první principy",
};

export interface FlowPhase {
  name: string;
  minutes: number;
  method: string;
  teacher: string;
  pupils: string;
  level: number | null;
  evidence: { criterion: number; technique: string }[];
  /** A lesson worked out in the chat also keeps how to lead the activity. */
  description?: string;
  steps?: string[];
  prompts?: string[];
}

export interface LessonFlow {
  model: FlowModel;
  why: string;
  minutes: number;
  phases: FlowPhase[];
  materials: string[];
  watch_out: { misconception: string; return_in: string }[];
  exit_ticket: string;
  merrill_check: { principle: string; met: boolean; how: string }[];
  /** From a lesson worked out in the chat (`src/lib/lessonDesign.ts`). */
  preparation?: string[];
  faster?: string[];
  support?: string[];
  tips?: string[];
}

export function flowFromMaterials(materials: unknown): LessonFlow | null {
  const flow = (materials as { lesson_flow?: LessonFlow } | null)?.lesson_flow;
  return flow && Array.isArray(flow.phases) ? flow : null;
}

export function totalMinutes(flow: Pick<LessonFlow, "phases">): number {
  return flow.phases.reduce((sum, p) => sum + (Number(p.minutes) || 0), 0);
}

/** The body for `lesson-flow` from a lesson's goal and criteria. */
export function lessonFlowRequest(input: {
  goal: { title: string; mk_level: number | null; mk_process: string | null; mk_dimension: string | null; learning_contexts: string[] };
  criteria: { teacher_text: string | null; description: string }[];
  subject: string;
  grade: string;
  minutes: 45 | 90;
  concepts?: string;
  textbook?: string;
}) {
  return {
    goal: input.goal.title,
    level: input.goal.mk_level,
    process: input.goal.mk_process,
    dimension: input.goal.mk_dimension,
    contexts: input.goal.learning_contexts ?? [],
    criteria: input.criteria.map((c) => c.teacher_text || c.description),
    subject: input.subject,
    grade: input.grade,
    minutes: input.minutes,
    concepts: input.concepts ?? "",
    textbook: input.textbook ?? "",
  };
}

/** The course of the lesson as plain text for the lesson's "Průběh hodiny" field. */
export function flowAsText(flow: Pick<LessonFlow, "phases">): string {
  return flow.phases
    .map((p) => [`${p.name} (${p.minutes} min): ${p.method}`, p.pupils && `Žáci: ${p.pupils}`, p.teacher && `Učitel: ${p.teacher}`].filter(Boolean).join("\n"))
    .join("\n\n");
}
