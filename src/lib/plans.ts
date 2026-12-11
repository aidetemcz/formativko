import { fold } from "@/lib/classList";

/** A thematic plan in Učivo → Tematické plány. */
export interface PlanRow {
  id: string;
  name: string;
  subject: string;
  className: string;
  lessons: number;
}

/** Plans sorted by subject, class and name, filtered by one accent-insensitive query over all three. */
export function filterPlans(rows: PlanRow[], query: string): PlanRow[] {
  const q = fold(query.trim());
  const sorted = [...rows].sort(
    (a, b) =>
      a.subject.localeCompare(b.subject, "cs") || a.className.localeCompare(b.className, "cs") || a.name.localeCompare(b.name, "cs"),
  );
  if (!q) return sorted;
  return sorted.filter((r) => [r.name, r.subject, r.className].some((t) => fold(t).includes(q)));
}

/** Name suggested for a plan reused in another class: the subject and the class. */
export function reusedPlanName(subject: string | undefined, className: string | undefined): string {
  return [subject, className].filter(Boolean).join(" ");
}

export function lessonsLabel(n: number): string {
  return `${n} ${n === 1 ? "lekce" : n >= 2 && n <= 4 ? "lekce" : "lekcí"}`;
}
