import { Link } from "react-router-dom";
import { LevelChip } from "@/components/shared/LevelChip";
import { useStudentLevels, type StudentCriterionLevel } from "@/hooks/useStudentProgress";

function groupByGoal(rows: StudentCriterionLevel[]) {
  const groups = new Map<string, StudentCriterionLevel[]>();
  for (const r of rows) groups.set(r.goal, [...(groups.get(r.goal) ?? []), r]);
  return [...groups.entries()];
}

const EMPTY: Record<"teacher" | "self", string> = {
  teacher: "Zatím od vás nemá žádnou úroveň. Vznikne v záznamu v hodině nebo v Nápadech.",
  self: "Žák se zatím sám nehodnotil. Sebehodnocení vznikne z propustky online nebo na papíře.",
};

/**
 * The pupil's levels per criterion from one side (teacher's decision
 * 16. 12. 2026): the pupil's self-assessment and the teacher's own levels are
 * two cards of the profile. A difference between them is a topic for a
 * conversation, not an error.
 */
export function StudentLevels({ studentId, source }: { studentId: string; source: "teacher" | "self" }) {
  const { data: all = [], isLoading } = useStudentLevels(studentId);
  if (isLoading) return null;
  const rows = all.filter((r) => r[source]);
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{EMPTY[source]}</p>;

  return (
    <div className="space-y-4">
      {groupByGoal(rows).map(([goal, items]) => (
        <div key={goal}>
          <p className="mb-1.5 text-sm font-medium">
            {items[0].lesson ? (
              <Link to={`/lekce/${items[0].lesson.id}`} className="hover:underline">
                {items[0].lesson.title}
              </Link>
            ) : (
              goal
            )}
          </p>
          <ul className="space-y-1.5">
            {items.map((r) => (
              <li key={r.criterionId} className="flex items-center justify-between gap-4 text-sm">
                <span className="min-w-0">{r.criterion}</span>
                <LevelChip level={r[source]?.level} scale={r.scale} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
