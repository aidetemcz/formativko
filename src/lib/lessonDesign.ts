import type { LessonFlow } from "@/lib/lessonFlow";

/**
 * A lesson worked out in the chat from an idea (assistant 08, teacher's
 * decision 9. 12. 2026): course of the lesson by E-U-R as a table, the
 * activities described for the teacher, preparation and adjustments. The
 * RVP outcome, goal, criteria and individualizations are added on save.
 */
export type EurPhase = "evokace" | "uvedomeni" | "reflexe";

export const EUR_LABELS: Record<EurPhase, string> = {
  evokace: "Evokace",
  uvedomeni: "Uvědomění si významu",
  reflexe: "Reflexe",
};

export interface LessonDesignPhase {
  eur: EurPhase;
  name: string;
  minutes: number;
  teacher: string;
  pupils: string;
  description: string;
  steps: string[];
  prompts: string[];
}

export interface LessonDesign {
  title: string;
  topic: string;
  overview: string;
  develops: string;
  social_form: string;
  materials: string[];
  preparation: string[];
  phases: LessonDesignPhase[];
  faster: string[];
  support: string[];
  tips: string[];
}

/** "0–5 min", "5–12 min", … for the table. */
export function phaseTimes(phases: Pick<LessonDesignPhase, "minutes">[]): string[] {
  let t = 0;
  return phases.map((p) => {
    const from = t;
    t += Number(p.minutes) || 0;
    return `${from}–${t} min`;
  });
}

/** Phases grouped by E-U-R, in order, for the description of the activities. */
export function phasesByEur(phases: LessonDesignPhase[]): { eur: EurPhase; phases: LessonDesignPhase[] }[] {
  const groups: { eur: EurPhase; phases: LessonDesignPhase[] }[] = [];
  for (const p of phases) {
    const last = groups[groups.length - 1];
    if (last && last.eur === p.eur) last.phases.push(p);
    else groups.push({ eur: p.eur, phases: [p] });
  }
  return groups;
}

/** The whole lesson as plain text: for the lesson's "Průběh hodiny" field and for the goal assistant on save. */
export function designAsText(d: LessonDesign): string {
  const times = phaseTimes(d.phases);
  return [
    d.overview,
    ...d.phases.map((p, i) =>
      [
        `${EUR_LABELS[p.eur]} – ${p.name} (${times[i]})`,
        p.teacher && `Učitel: ${p.teacher}`,
        p.pupils && `Žáci: ${p.pupils}`,
        p.description,
        ...p.steps.map((s) => `- ${s}`),
        ...p.prompts.map((s) => `- ${s}`),
      ]
        .filter(Boolean)
        .join("\n"),
    ),
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** The design as the lesson's stored course (`lessons.materials.lesson_flow`), so the lesson page shows it. */
export function flowFromDesign(d: LessonDesign, minutes: number): LessonFlow {
  return {
    model: "eur",
    why: d.overview,
    minutes,
    phases: d.phases.map((p) => ({
      name: EUR_LABELS[p.eur],
      minutes: p.minutes,
      method: p.name,
      teacher: p.teacher,
      pupils: p.pupils,
      level: null,
      evidence: [],
      description: p.description,
      steps: p.steps,
      prompts: p.prompts,
    })),
    materials: d.materials,
    watch_out: [],
    exit_ticket: "",
    merrill_check: [],
    preparation: d.preparation,
    faster: d.faster,
    support: d.support,
    tips: d.tips,
  };
}
