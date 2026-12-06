/**
 * The JČTÚ scale: four steps of progress on one criterion, J < Č < T < Ú.
 *
 * Since v3 phase 2 the scales live in `src/constants/scales.ts` (JČTÚ and
 * Eduvia); this file keeps the JČTÚ names for code that only knows JČTÚ and
 * the assessment sources.
 */
import { JCTU_SCALE, compareLevels, getLevel, pupilSentence as scalePupilSentence } from "./scales";

export type JctuCode = "J" | "C" | "T" | "U";

export interface JctuLevel {
  code: JctuCode;
  /** Letter shown in the UI. */
  letter: "J" | "Č" | "T" | "Ú";
  /** For the teacher. */
  label: string;
  /** General sentence for the pupil; each criterion also gets its own (prompt 03). */
  pupil: string;
}

/** Lowest to highest. */
export const JCTU_LEVELS = JCTU_SCALE.levels as readonly JctuLevel[];

export const JCTU_CODES: readonly JctuCode[] = JCTU_LEVELS.map((l) => l.code);

/** Pupil-facing sentences for one criterion, as stored in `evaluation_criteria.scale`. */
export type JctuScale = Record<JctuCode, string>;

export function isJctuCode(value: unknown): value is JctuCode {
  return typeof value === "string" && (JCTU_CODES as readonly string[]).includes(value);
}

export function getJctuLevel(code: JctuCode): JctuLevel {
  return getLevel("jctu", code) as JctuLevel;
}

/** Negative when `a` is a lower step than `b`. */
export function compareJctu(a: JctuCode, b: JctuCode): number {
  return compareLevels("jctu", a, b);
}

/** The sentence a pupil reads for one step of one criterion, falling back to the general one. */
export function pupilSentence(code: JctuCode, scale: Partial<JctuScale> | null | undefined): string {
  return scalePupilSentence("jctu", code, scale);
}

/** Where a level came from. */
export type AssessmentSource = "teacher" | "self_qr" | "self_paper";

export const ASSESSMENT_SOURCE_LABELS: Record<AssessmentSource, string> = {
  teacher: "Učitel",
  self_qr: "Sebehodnocení (online propustka)",
  self_paper: "Sebehodnocení (papírová propustka)",
};
