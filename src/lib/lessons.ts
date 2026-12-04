import { levelCodes, pupilSentence, type LevelCode, type ScaleCode } from "@/constants/scales";
import { monthOrder } from "@/constants/schoolYear";
import type { CurrentLevel, LessonDetail } from "@/hooks/usePlanLessons";

/** Lessons grouped by month, in school-year order; lessons without a month last. */
export function groupByMonth<T extends { month: string | null }>(lessons: T[]): { month: string; lessons: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const l of lessons) {
    const key = l.month?.trim() || "";
    groups.set(key, [...(groups.get(key) ?? []), l]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => monthOrder(a) - monthOrder(b))
    .map(([month, items]) => ({ month: month || "Bez měsíce", lessons: items }));
}

/** What an exit ticket says, editable before printing (zadání kap. 4.3). */
export interface ExitTicketTemplate {
  goal: string;
  criteria: { pupil: string; scale: Record<string, string>; level_scale: ScaleCode }[];
}

export function templateFrom(lesson: LessonDetail): ExitTicketTemplate {
  return {
    goal: lesson.goal?.pupil_text || lesson.goal?.title || "",
    criteria: lesson.criteria.map((c) => ({
      pupil: c.pupil_text || c.teacher_text || c.description,
      level_scale: c.level_scale ?? "jctu",
      scale: Object.fromEntries(
        levelCodes(c.level_scale).map((code) => [code, pupilSentence(c.level_scale, code, c.scale)]),
      ),
    })),
  };
}

/** Latest teacher level and latest self-assessment per pupil × criterion. */
export function levelMap(levels: CurrentLevel[]) {
  const map = new Map<string, { teacher?: LevelCode; self?: LevelCode; selfAt?: string }>();
  for (const l of levels) {
    const key = `${l.student_id}:${l.criterion_id}`;
    const entry = map.get(key) ?? {};
    if (l.source === "teacher") entry.teacher = l.level;
    else if (!entry.selfAt || l.assessed_at > entry.selfAt) {
      entry.self = l.level;
      entry.selfAt = l.assessed_at;
    }
    map.set(key, entry);
  }
  return map;
}
