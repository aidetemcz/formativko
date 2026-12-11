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
 * none, "Potřebuje větší podporu" or "Vítá náročnější zadání". It is stored in
 * `task_approach`; `bezna_podpora` of older profiles reads as none.
 */
export const TASK_APPROACHES: { code: TaskApproach; label: string }[] = [
  { code: "nizka_sebeduvera", label: "Potřebuje větší podporu" },
  { code: "zvidavost", label: "Vítá náročnější zadání" },
];

export function supportGroupLabel(code: string): string {
  return SUPPORT_GROUPS.find((g) => g.code === code)?.label ?? code;
}

export interface PupilNeeds {
  support_groups: string[] | null;
  support_level: number | null;
  gifted: boolean | null;
  task_approach: string | null;
}

/** The pupil has recorded needs (or is gifted): shown as a small mark in lists. */
export function hasNeeds(p: Partial<PupilNeeds>): boolean {
  return (p.support_groups?.length ?? 0) > 0 || !!p.support_level || !!p.gifted;
}

/**
 * What a model may learn about a pupil's needs: codes, level, giftedness and
 * approach to tasks, never notes or diagnoses (zadání v3 rozhodnutí 14).
 */
export function needsForAi(p: Partial<PupilNeeds>): string {
  const parts = [
    (p.support_groups?.length ?? 0) > 0 && `skupina PO: ${p.support_groups!.join(", ")}`,
    p.support_level && `stupeň podpory: ${p.support_level}`,
    p.gifted && "nadaný žák",
    TASK_APPROACHES.some((a) => a.code === p.task_approach) && TASK_APPROACHES.find((a) => a.code === p.task_approach)!.label.toLowerCase(),
  ].filter(Boolean);
  return parts.join("; ");
}
