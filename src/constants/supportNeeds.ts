/**
 * Needs in teaching (zadání v3 kap. 5.7, příloha C). Only the codes, the
 * level and the approach to tasks ever go to an AI model, and only under the
 * pupil's nickname. Diagnoses are not stored.
 *
 * No imports: the `/api` functions use it too.
 */
export type SupportGroup = "pas" | "mp" | "nks" | "sp" | "zp" | "tp" | "szn" | "spuch" | "vzo";
export type TaskApproach = "nizka_sebeduvera" | "bezna_podpora" | "zvidavost";

/** Groups of the Katalog podpůrných opatření. */
export const SUPPORT_GROUPS: { code: SupportGroup; label: string }[] = [
  { code: "pas", label: "Poruchy autistického spektra" },
  { code: "mp", label: "Mentální postižení" },
  { code: "nks", label: "Narušená komunikační schopnost" },
  { code: "sp", label: "Sluchové postižení" },
  { code: "zp", label: "Zrakové postižení" },
  { code: "tp", label: "Tělesné postižení" },
  { code: "szn", label: "Sociální znevýhodnění" },
  { code: "spuch", label: "Specifické poruchy učení a chování (včetně ADHD/ADD)" },
  { code: "vzo", label: "Vzácná onemocnění" },
];

export const MAX_SUPPORT_GROUPS = 2;
export const SUPPORT_LEVELS = [1, 2, 3, 4, 5] as const;

/**
 * The single choice in the pupil's profile (teacher's decision 11. 12. 2026):
 * three groups of pupils. Stored in `task_approach`; nothing picked reads as
 * standard support. "Vítá náročnější zadání" replaced the old "Nadaný žák".
 */
export const TASK_APPROACHES: { code: TaskApproach; label: string }[] = [
  { code: "nizka_sebeduvera", label: "Potřebuje větší podporu" },
  { code: "bezna_podpora", label: "Standardní podpora" },
  { code: "zvidavost", label: "Vítá náročnější zadání" },
];

export function supportGroupLabel(code: string): string {
  return SUPPORT_GROUPS.find((g) => g.code === code)?.label ?? code;
}

/**
 * What the profile holds about needs now: the single choice and the
 * teacher's own words (`needs_text`, checked for diagnoses before saving).
 * Groups of the Katalog PO, the level of support and `gifted` stay in the
 * database from before but are no longer shown or used.
 */
export interface PupilNeeds {
  task_approach: string | null;
  needs_text: string | null;
}

export const NEEDS_HINT =
  "Popište, co žák ve výuce konkrétně potřebuje, např. „Při sčítání potřebuje více času.“ nebo „Delší zadání mu pomůže rozdělit na kroky.“ Nepište diagnózu, zdravotní ani rodinné údaje, jen to, co pomáhá v hodině.";

export function needsSupport(p: Partial<PupilNeeds>): boolean {
  return p.task_approach === "nizka_sebeduvera";
}

export function welcomesChallenge(p: Partial<PupilNeeds>): boolean {
  return p.task_approach === "zvidavost";
}

/** The pupil gets an individual version of a lesson: more support, a challenge, or needs written down. */
export function hasNeeds(p: Partial<PupilNeeds>): boolean {
  return needsSupport(p) || welcomesChallenge(p) || !!p.needs_text?.trim();
}

/** Short label of the choice for lists ("podpora", "výzva"), empty for standard support. */
export function needsTag(p: Partial<PupilNeeds>): string {
  return needsSupport(p) ? "podpora" : welcomesChallenge(p) ? "výzva" : "";
}

/**
 * What a model may learn about a pupil's needs: the choice and the teacher's
 * words, under the nickname. `anon` pseudonymises the words (other pupils'
 * names); a diagnosis never gets there, the text is checked before saving.
 */
export function needsForAi(p: Partial<PupilNeeds>, anon: (s: string) => string = (s) => s): string {
  const choice = TASK_APPROACHES.find((a) => a.code === p.task_approach);
  const text = p.needs_text?.trim();
  if (!choice && !text) return "";
  return [`${(choice ?? TASK_APPROACHES[1]).label.toLowerCase()}`, text && `slovy učitele: ${anon(text)}`].filter(Boolean).join("; ");
}
