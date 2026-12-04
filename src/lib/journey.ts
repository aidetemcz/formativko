import { monthOrder } from "@/constants/schoolYear";
import { compareLevels, isMastered, type LevelCode, type ScaleCode } from "@/constants/scales";

/**
 * A pupil's learning journey (zadání v3 kap. 5.7): what the pupil's classes
 * have taught, where the pupil stands on each criterion, which key
 * competences the lessons developed, what the pupil masters and where to move
 * on. For the teacher only. It shows what was developed, never a score of a
 * competence, and for goals on levels 5–6 the quality of reflection, never
 * the pupil's emotions or motivation.
 */

export interface JourneyCriterionRow {
  id: string;
  teacher_text: string | null;
  pupil_text: string | null;
  description: string;
  level_scale: ScaleCode;
  position: number | null;
  sort_order: number;
}

export interface JourneyPlacement {
  class_id: string;
  taught_on: string | null;
  classes: { name: string } | null;
  lessons: {
    id: string;
    title: string;
    month: string | null;
    topic: string;
    concept_ids: string[] | null;
    subjects: { name: string } | null;
    lesson_goals?: {
      educational_goals: {
        title: string;
        pupil_text: string | null;
        mk_level: number | null;
        competences: { name: string; evidence?: string }[] | null;
        evaluation_criteria: JourneyCriterionRow[];
      } | null;
    }[];
  } | null;
}

export interface JourneyLevel {
  criterion_id: string;
  source: string;
  level: LevelCode;
  assessed_at: string;
}

export interface JourneyProof {
  id: string;
  title: string;
  type: string;
  date: string;
  lesson_id: string | null;
}

export interface JourneyCriterion {
  id: string;
  text: string;
  scale: ScaleCode;
  teacher: LevelCode | null;
  self: LevelCode | null;
}

export interface JourneyLesson {
  id: string;
  title: string;
  className: string;
  subject: string;
  date: string | null;
  month: string | null;
  pupilGoal: string;
  goalLevel: number | null;
  competences: string[];
  conceptIds: string[];
  criteria: JourneyCriterion[];
  proofs: JourneyProof[];
}

/** Taught lessons of the pupil's classes, oldest first, each with the pupil's levels and proofs. */
export function buildTimeline(placements: JourneyPlacement[], levels: JourneyLevel[], proofs: JourneyProof[]): JourneyLesson[] {
  const latest = (criterionId: string, teacher: boolean) =>
    levels
      .filter((l) => l.criterion_id === criterionId && (l.source === "teacher") === teacher)
      .sort((a, b) => b.assessed_at.localeCompare(a.assessed_at))[0]?.level ?? null;

  const seen = new Set<string>();
  return placements
    .filter((p) => p.lessons && !seen.has(p.lessons.id) && seen.add(p.lessons.id))
    .map((p) => {
      const l = p.lessons!;
      const goal = l.lesson_goals?.[0]?.educational_goals ?? null;
      const criteria = [...(goal?.evaluation_criteria ?? [])]
        .sort((a, b) => (a.position ?? a.sort_order + 1) - (b.position ?? b.sort_order + 1))
        .map((c) => ({
          id: c.id,
          text: c.pupil_text || c.teacher_text || c.description,
          scale: c.level_scale ?? "jctu",
          teacher: latest(c.id, true),
          self: latest(c.id, false),
        }));
      return {
        id: l.id,
        title: l.title,
        className: p.classes?.name ?? "",
        subject: l.subjects?.name ?? "",
        date: p.taught_on,
        month: l.month,
        pupilGoal: goal?.pupil_text || goal?.title || "",
        goalLevel: goal?.mk_level ?? null,
        competences: (goal?.competences ?? []).map((c) => c.name).filter(Boolean),
        conceptIds: l.concept_ids ?? [],
        criteria,
        proofs: proofs.filter((pr) => pr.lesson_id === l.id).sort((a, b) => a.date.localeCompare(b.date)),
      };
    })
    .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || monthOrder(a.month) - monthOrder(b.month));
}

export interface CriterionOnJourney extends JourneyCriterion {
  lessonId: string;
  lessonTitle: string;
}

function allCriteria(timeline: JourneyLesson[]): CriterionOnJourney[] {
  return timeline.flatMap((l) => l.criteria.map((c) => ({ ...c, lessonId: l.id, lessonTitle: l.title })));
}

/** "Co už zvládá": the teacher's level from T (JČTÚ) or from A (Eduvia). */
export function masteredCriteria(timeline: JourneyLesson[]): CriterionOnJourney[] {
  return allCriteria(timeline).filter((c) => c.teacher && isMastered(c.scale, c.teacher));
}

/** "Kde se posunout": criteria the teacher assessed below that, lowest first. */
export function criteriaToImprove(timeline: JourneyLesson[]): CriterionOnJourney[] {
  return allCriteria(timeline)
    .filter((c) => c.teacher && !isMastered(c.scale, c.teacher))
    .sort((a, b) => (a.scale === b.scale ? compareLevels(a.scale, a.teacher!, b.teacher!) : 0));
}

/** One of the eight key competences of RVP ZV 2025, as the concept map lists them. */
export interface CompetenceCategory {
  code: string;
  name: string;
  parts: { code: string; name: string }[];
}

function fold(s: string): string {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** The words that tell competences apart ("k učení", "komunikativní", "digitální"…). */
function keyWords(categoryName: string): string[] {
  const stop = new Set(["kompetence", "klicova", "klicove", "k", "a", "ke", "pro", "oblast"]);
  return fold(categoryName)
    .split(/[^a-z]+/)
    .filter((w) => w.length > 2 && !stop.has(w));
}

/**
 * Which key competence a goal's competence names. Assistant 01 writes names
 * ("Kompetence k učení", sometimes with a code), so a code wins, then the
 * category's distinctive words; cross-curricular themes match none.
 */
export function matchCompetence(name: string, categories: CompetenceCategory[]): CompetenceCategory | null {
  const n = fold(name);
  const byCode = categories.find((c) => n.includes(fold(c.code)) || c.parts.some((p) => n.includes(fold(p.code))));
  if (byCode) return byCode;
  // Word stems, so RVP 2021 names ("komunikativní", "sociální a personální")
  // still find the 2025 categories ("komunikační", "osobnostní a sociální").
  let best: CompetenceCategory | null = null;
  let bestHits = 0;
  for (const c of categories) {
    const hits = keyWords(c.name).filter((w) => n.includes(w.slice(0, 6))).length;
    if (hits > bestHits) {
      best = c;
      bestHits = hits;
    }
  }
  return best;
}

export interface CompetenceOnJourney {
  category: CompetenceCategory;
  lessons: JourneyLesson[];
  /** The pupil's teacher levels on the criteria of those lessons. */
  criteria: CriterionOnJourney[];
}

/** Each key competence with the lessons that developed it — what was developed, not a score. */
export function competencesOnJourney(timeline: JourneyLesson[], categories: CompetenceCategory[]): CompetenceOnJourney[] {
  return categories.map((category) => {
    const lessons = timeline.filter((l) => l.competences.some((name) => matchCompetence(name, categories)?.code === category.code));
    return {
      category,
      lessons,
      criteria: lessons.flatMap((l) => l.criteria.map((c) => ({ ...c, lessonId: l.id, lessonTitle: l.title }))),
    };
  });
}
