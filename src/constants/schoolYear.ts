/** Months of the Czech school year, in order. `lessons.month` holds one of these. */
export const SCHOOL_MONTHS = [
  "září", "říjen", "listopad", "prosinec", "leden", "únor", "březen", "duben", "květen", "červen",
] as const;

export type SchoolMonth = (typeof SCHOOL_MONTHS)[number];

/** Position in the school year; unknown or empty months sort last. */
export function monthOrder(month: string | null | undefined): number {
  const i = SCHOOL_MONTHS.indexOf((month ?? "").trim().toLowerCase() as SchoolMonth);
  return i < 0 ? SCHOOL_MONTHS.length : i;
}

/** The school month of a date; July and August count as September. */
export function schoolMonthOf(date: Date): SchoolMonth {
  const m = date.getMonth(); // 0 = January
  const map: Record<number, SchoolMonth> = {
    0: "leden", 1: "únor", 2: "březen", 3: "duben", 4: "květen", 5: "červen",
    6: "září", 7: "září", 8: "září", 9: "říjen", 10: "listopad", 11: "prosinec",
  };
  return map[m];
}

// ─── Grades (classes.grade, teacher's decision 18. 12. 2026) ───────────────────

export type GradeCode = `zs-${number}` | `gym-${number}` | `ss-${number}`;

const GYM_NAMES = ["prima", "sekunda", "tercie", "kvarta", "kvinta", "sexta", "septima", "oktáva"];

/** The grades a class can have, grouped as in the pickers. */
export const GRADE_GROUPS: { label: string; grades: { code: string; label: string }[] }[] = [
  { label: "Základní škola", grades: Array.from({ length: 9 }, (_, i) => ({ code: `zs-${i + 1}`, label: `${i + 1}. třída` })) },
  {
    label: "Víceleté gymnázium",
    grades: GYM_NAMES.map((n, i) => ({ code: `gym-${i + 1}`, label: n.charAt(0).toUpperCase() + n.slice(1) })),
  },
  { label: "Střední škola", grades: Array.from({ length: 4 }, (_, i) => ({ code: `ss-${i + 1}`, label: `${i + 1}. ročník SŠ` })) },
];

/** "3. třída", "Prima", "2. ročník SŠ"; "" for an unknown code. */
export function gradeLabel(code: string | null | undefined): string {
  for (const g of GRADE_GROUPS) {
    const hit = g.grades.find((x) => x.code === code);
    if (hit) return g.label === "Základní škola" ? `${hit.label} ZŠ` : hit.label;
  }
  return "";
}

/**
 * The grade as the prompts and the RVP lookup read it: "3. ročník ZŠ",
 * "prima víceletého gymnázia (odpovídá 6. ročníku ZŠ)", "2. ročník SŠ".
 */
export function gradeForAi(code: string | null | undefined): string {
  const m = (code ?? "").match(/^(zs|gym|ss)-(\d)$/);
  if (!m) return "";
  const n = Number(m[2]);
  if (m[1] === "zs") return `${n}. ročník ZŠ`;
  if (m[1] === "ss") return `${n}. ročník SŠ`;
  const name = GYM_NAMES[n - 1];
  return n <= 4 ? `${name} víceletého gymnázia (odpovídá ${n + 5}. ročníku ZŠ)` : `${name} víceletého gymnázia (odpovídá ${n - 4}. ročníku SŠ)`;
}

/**
 * The grade of a class: from its `grade` when set, else read from the name
 * ("7.B" → "7. ročník", also "Žlutá třída 3."); anything else stays as it is.
 */
export function gradeFromClassName(cls: string | { name?: string | null; grade?: string | null } | null | undefined): string {
  if (cls && typeof cls === "object") {
    const fromGrade = gradeForAi(cls.grade);
    if (fromGrade) return fromGrade;
  }
  const name = (typeof cls === "string" ? cls : cls?.name ?? "").trim();
  // "3.A", "7 B", but also "Žlutá třída 3." (a number with a dot anywhere).
  const m = name.match(/^(\d{1,2})/) ?? name.match(/(?:^|\s)(\d{1,2})\.(?!\d)/);
  return m ? `${m[1]}. ročník` : name;
}

/** The pupil's first name and the initial of the last name: "Adam B." */
export function shortPupilName(s: { first_name: string; last_name: string }): string {
  return s.last_name ? `${s.first_name} ${s.last_name.charAt(0)}.` : s.first_name;
}

export interface SchoolPeriod {
  id: string;
  label: string;
  /** ISO dates, inclusive. */
  from: string;
  to: string;
}

/** The school year a date belongs to: from September; July and August lead into the next one. */
export function schoolYearStart(today: Date): number {
  return today.getMonth() >= 6 ? today.getFullYear() : today.getFullYear() - 1;
}

/** 1st term, 2nd term and the whole year of the school year `today` falls in. */
export function schoolPeriods(today: Date): SchoolPeriod[] {
  const y = schoolYearStart(today);
  const year = `${y}/${String(y + 1).slice(2)}`;
  return [
    { id: "1", label: `1. pololetí ${year}`, from: `${y}-09-01`, to: `${y + 1}-01-31` },
    { id: "2", label: `2. pololetí ${year}`, from: `${y + 1}-02-01`, to: `${y + 1}-06-30` },
    { id: "rok", label: `Celý školní rok ${year}`, from: `${y}-09-01`, to: `${y + 1}-06-30` },
  ];
}

/** The period `today` is in: the 1st term until January, the 2nd from February. */
export function currentPeriod(today: Date): SchoolPeriod {
  const [first, second] = schoolPeriods(today);
  const iso = today.toISOString().slice(0, 10);
  return iso >= second.from && iso <= second.to ? second : first;
}

/** School months a period covers ("září"…"leden" for the 1st term). */
export function monthsInPeriod(period: Pick<SchoolPeriod, "from" | "to">): SchoolMonth[] {
  const months: SchoolMonth[] = [];
  const d = new Date(`${period.from}T12:00:00`);
  const end = new Date(`${period.to}T12:00:00`);
  while (d <= end) {
    const m = schoolMonthOf(d);
    if (d.getMonth() !== 6 && d.getMonth() !== 7 && !months.includes(m)) months.push(m);
    d.setMonth(d.getMonth() + 1, 1);
  }
  return months;
}
