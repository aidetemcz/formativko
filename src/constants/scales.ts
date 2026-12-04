/**
 * Level scales (zadání v3 kap. 5.2). The teacher's pedagogical model picks
 * the scale of every new criterion:
 *
 * - Vysvědčení JINAK (ZŠ): JČTÚ, J < Č < T < Ú
 * - Eduvia (SŠ): D < C < B− < B+ < A < Z
 *
 * Levels describe progress, not performance: their colours are design tokens
 * and never the red and green of a grade. Eduvia's conversion to marks 1–5 is
 * deliberately left out.
 *
 * The database stores ASCII codes (`J C T U`, `D C BM BP A Z`) together with
 * the scale (`level_scale`). `C` exists in both scales and means something
 * else in each, so a level is never read without its scale.
 *
 * This file has no imports: the `/api` functions use it too.
 */

export type ScaleCode = "jctu" | "eduvia";
export type PedagogicalModel = "vysvedceni_jinak" | "eduvia";
export type LevelCode = "J" | "C" | "T" | "U" | "D" | "BM" | "BP" | "A" | "Z";

export interface ScaleLevel {
  code: LevelCode;
  /** Shown in the UI. */
  letter: string;
  /** For the teacher. */
  label: string;
  /** General sentence for the pupil; each criterion also gets its own. */
  pupil: string;
}

export interface Scale {
  code: ScaleCode;
  name: string;
  /** Lowest to highest. */
  levels: readonly ScaleLevel[];
  /** "Zvládá" from this level up (one place for both scales). */
  masteredFrom: LevelCode;
}

export const JCTU_SCALE: Scale = {
  code: "jctu",
  name: "J–Č–T–Ú (Vysvědčení JINAK)",
  levels: [
    { code: "J", letter: "J", label: "Ještě neosvojeno", pupil: "Ještě mi to nejde a stále se učím." },
    { code: "C", letter: "Č", label: "Částečně osvojeno", pupil: "Trochu mi to jde, ale dělám chyby." },
    { code: "T", letter: "T", label: "Téměř osvojeno", pupil: "Skoro už to zvládnu sám/sama s drobnou pomocí." },
    { code: "U", letter: "Ú", label: "Úplně osvojeno", pupil: "Úplně to umím sám/sama." },
  ],
  masteredFrom: "T",
};

/** Labels from Eduvia „2 Prostředky hodnocení“, pupil wording from „7 Sebehodnocení žáků“ (7.2). */
export const EDUVIA_SCALE: Scale = {
  code: "eduvia",
  name: "D–Z (Eduvia)",
  levels: [
    { code: "D", letter: "D", label: "Zatím nesplňuje očekávání", pupil: "Zatím nezvládám." },
    { code: "C", letter: "C", label: "Dosahuje základní úrovně", pupil: "Zvládám základy s výraznou pomocí." },
    { code: "BM", letter: "B−", label: "Dosahuje rozvíjející se úrovně", pupil: "Rozvíjím se." },
    { code: "BP", letter: "B+", label: "Téměř splňuje očekávání", pupil: "Téměř zvládám samostatně." },
    { code: "A", letter: "A", label: "Splňuje očekávání", pupil: "Zvládám samostatně." },
    { code: "Z", letter: "Z", label: "Překonává očekávání", pupil: "Zvládám víc, než se očekává." },
  ],
  // A is the expected standard.
  masteredFrom: "A",
};

export const SCALES: Record<ScaleCode, Scale> = { jctu: JCTU_SCALE, eduvia: EDUVIA_SCALE };

export const PEDAGOGICAL_MODELS: { code: PedagogicalModel; label: string; hint: string; scale: ScaleCode }[] = [
  { code: "vysvedceni_jinak", label: "Vysvědčení JINAK", hint: "Pro ZŠ. Škála J, Č, T, Ú.", scale: "jctu" },
  { code: "eduvia", label: "Eduvia", hint: "Pro SŠ. Škála D, C, B−, B+, A, Z.", scale: "eduvia" },
];

export function isScaleCode(value: unknown): value is ScaleCode {
  return value === "jctu" || value === "eduvia";
}

/** Unknown or missing scale reads as JČTÚ, the scale of every row before v3. */
export function getScale(code: string | null | undefined): Scale {
  return isScaleCode(code) ? SCALES[code] : JCTU_SCALE;
}

export function scaleForModel(model: string | null | undefined): ScaleCode {
  return model === "eduvia" ? "eduvia" : "jctu";
}

export function levelCodes(scale: string | null | undefined): LevelCode[] {
  return getScale(scale).levels.map((l) => l.code);
}

export function isLevelCode(scale: string | null | undefined, value: unknown): value is LevelCode {
  return typeof value === "string" && (levelCodes(scale) as string[]).includes(value);
}

export function getLevel(scale: string | null | undefined, code: string | null | undefined): ScaleLevel | undefined {
  return getScale(scale).levels.find((l) => l.code === code);
}

/** 0 for the lowest step; -1 when the code is not on the scale. */
export function levelIndex(scale: string | null | undefined, code: string | null | undefined): number {
  return levelCodes(scale).indexOf(code as LevelCode);
}

/** Negative when `a` is a lower step than `b` (same scale). */
export function compareLevels(scale: string | null | undefined, a: string, b: string): number {
  return levelIndex(scale, a) - levelIndex(scale, b);
}

/** Where the level sits between 0 (lowest) and 1 (highest), for scales of different length. */
export function levelShare(scale: string | null | undefined, code: string | null | undefined): number {
  const i = levelIndex(scale, code);
  const n = levelCodes(scale).length;
  return i < 0 ? 0 : i / (n - 1);
}

/** "Zvládá": JČTÚ from T, Eduvia from A. */
export function isMastered(scale: string | null | undefined, code: string | null | undefined): boolean {
  const s = getScale(scale);
  const i = levelIndex(s.code, code);
  return i >= 0 && i >= levelIndex(s.code, s.masteredFrom);
}

/** The sentence a pupil reads for one step of one criterion, falling back to the general one. */
export function pupilSentence(
  scale: string | null | undefined,
  code: string,
  sentences: Partial<Record<string, string>> | null | undefined,
): string {
  const specific = sentences?.[code]?.trim();
  return specific || getLevel(scale, code)?.pupil || "";
}

/** "J–Č–T–Ú" or "D–C–B−–B+–A–Z", for prompts and help texts. */
export function scaleLetters(scale: string | null | undefined): string {
  return getScale(scale).levels.map((l) => l.letter).join("–");
}
