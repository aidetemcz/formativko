import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { sortLessons, criterionRow, type LessonDetail } from "@/hooks/usePlanLessons";
import { groupByMonth, levelMap, templateFrom } from "@/lib/lessons";
import { Propustka } from "@/components/print/PrintParts";
import { pupilTemplate, withIds } from "@/lib/print";

const lesson = {
  id: "l1",
  title: "Části rostliny",
  goal: { id: "g1", title: "Žák popíše části rostliny.", pupil_text: "Dnes se učím popsat části rostliny." },
  criteria: [
    {
      id: "c1",
      teacher_text: "Pojmenuje kořen, stonek, list a květ.",
      description: "Pojmenuje kořen, stonek, list a květ.",
      pupil_text: "Pojmenuji části rostliny.",
      scale: { J: "Části ještě pletu.", C: "Pojmenuji dvě části.", T: "Pojmenuji skoro všechny.", U: "" },
      svp_variants: [],
      position: 1,
      sort_order: 0,
    },
  ],
} as unknown as LessonDetail;

describe("lessons in a plan", () => {
  it("sort by school month, then position", () => {
    const sorted = sortLessons([
      { title: "B", month: "říjen", position: 2 },
      { title: "A", month: "září", position: 5 },
      { title: "C", month: "říjen", position: 1 },
      { title: "D", month: null, position: 1 },
    ]);
    expect(sorted.map((l) => l.title)).toEqual(["A", "C", "B", "D"]);
  });

  it("group by month with lessons without one last", () => {
    const groups = groupByMonth([{ month: "říjen" }, { month: null }, { month: "září" }]);
    expect(groups.map((g) => g.month)).toEqual(["září", "říjen", "Bez měsíce"]);
  });

  it("save a criterion with both versions and its scale", () => {
    const row = criterionRow({ teacher: "T", pupil: "P", scale: { J: "j", C: "c", T: "t", U: "u" }, svp_variants: [] }, 1);
    expect(row).toMatchObject({ description: "T", teacher_text: "T", pupil_text: "P", position: 2, sort_order: 1 });
    expect(row).not.toHaveProperty("level_descriptors");
  });

  it("keep the teacher's level and the newest self-assessment apart", () => {
    const map = levelMap([
      { student_id: "s", criterion_id: "c", source: "teacher", level: "T", level_scale: "jctu", assessed_at: "2026-09-10" },
      { student_id: "s", criterion_id: "c", source: "self_paper", level: "C", level_scale: "jctu", assessed_at: "2026-09-12" },
      { student_id: "s", criterion_id: "c", source: "self_qr", level: "U", level_scale: "jctu", assessed_at: "2026-09-11" },
    ]);
    expect(map.get("s:c")).toMatchObject({ teacher: "T", self: "C" });
  });
});

describe("exit ticket", () => {
  const template = templateFrom(lesson);

  it("takes the goal and criteria in the pupil's words, general sentences where missing", () => {
    expect(template.goal).toBe("Dnes se učím popsat části rostliny.");
    expect(template.criteria[0].pupil).toBe("Pojmenuji části rostliny.");
    expect(template.criteria[0].scale.U).toBe("Úplně to umím sám/sama.");
  });

  it("prints the nickname and the sheet's QR, never the name", () => {
    const t = pupilTemplate(withIds(template, ["c1"]), null);
    render(<Propustka template={t} nickname="Modrá vydra" code="abc123def456" heading="Prvouka · 3.A" address="ty" />);
    expect(screen.getByText("Modrá vydra")).toBeInTheDocument();
    expect(screen.queryByText(/Adam/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("QR kód listu abc123def456")).toBeInTheDocument();
    for (const letter of ["J", "Č", "T", "Ú"]) expect(screen.getByText(letter)).toBeInTheDocument();
    expect(screen.getByText("Co mi pomohlo:")).toBeInTheDocument();
    expect(screen.getByText("Na čem chci ještě pracovat:")).toBeInTheDocument();
    expect(screen.getByText(/Tohle se neznámkuje/)).toBeInTheDocument();
    expect(screen.getByText(/zaškrtni jedno políčko/)).toBeInTheDocument();
  });

  it("leaves a line for the nickname on a blank sheet and speaks to pupils as vy when chosen", () => {
    const t = pupilTemplate(withIds(template, ["c1"]), null);
    render(<Propustka template={t} nickname={null} code={null} heading="" address="vy" />);
    expect(screen.getByText(/Přezdívka:/)).toBeInTheDocument();
    expect(screen.getByText(/zaškrtněte jedno políčko/)).toBeInTheDocument();
  });
});
