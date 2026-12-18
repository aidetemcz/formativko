/**
 * RVP ZV 2025 outcomes always start with their code ("MAT-MAT-001-ZV5-001
 * Řeší problémy…"); anything else in `lessons.rvp_outcome` came from a
 * school's plan and is an ŠVP outcome (teacher's decision 18. 12. 2026).
 * No imports: `/api` uses it too.
 */
const RVP_CODE = /^[A-ZÁ-Ž]{2,5}(-[A-Z0-9]{2,6}){2,5}\b/;

export function isRvpOutcome(text: string | null | undefined): boolean {
  return RVP_CODE.test((text ?? "").trim());
}

/** The lesson's RVP outcome (only a coded one) and its ŠVP outcome (its own field, else an uncoded `rvp_outcome`). */
export function lessonOutcomes(lesson: { rvp_outcome?: string | null; svp_outcome?: string | null }): { rvp: string; svp: string } {
  const rvp = (lesson.rvp_outcome ?? "").trim();
  const svp = (lesson.svp_outcome ?? "").trim();
  return isRvpOutcome(rvp) ? { rvp, svp } : { rvp: "", svp: svp || rvp };
}
