import { beforeEach, describe, expect, it, vi } from "vitest";
import { groupScanPages, joinPupilLines, type ScanPage } from "@/lib/pending";

/** Rows the code inserted or updated, per table (a fake Supabase client). */
const inserted: Record<string, Record<string, unknown>[]> = {};
const updated: Record<string, unknown>[] = [];

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      const builder: Record<string, unknown> = {};
      builder.insert = (value: unknown) => {
        const rows = (Array.isArray(value) ? value : [value]) as Record<string, unknown>[];
        (inserted[table] ??= []).push(...rows);
        const n = inserted[table].length;
        builder.select = () => builder;
        builder.single = async () => ({ data: { id: `${table}-${n}` }, error: null });
        builder.then = (resolve: (v: unknown) => void) => resolve({ error: null });
        return builder;
      };
      builder.update = (value: Record<string, unknown>) => {
        updated.push({ table, ...value });
        builder.eq = async () => ({ error: null });
        return builder;
      };
      return builder;
    },
  },
}));

const { approveItem } = await import("@/hooks/usePendingItems");

const lesson = {
  id: "l1",
  title: "Rostliny",
  goal_id: "g1",
  criteria: [
    { id: "c1", text: "Ukážu kořen.", level_scale: "jctu" as const },
    { id: "c2", text: "Pojmenuji květ.", level_scale: "jctu" as const },
  ],
};
const lessons = new Map([["l1", lesson], ["l2", { ...lesson, id: "l2", goal_id: null }]]);
const base = { source: "self_paper", file_path: "t1/p.jpg", class_id: "k1", needs_review: false, created_at: "", students: null };

beforeEach(() => {
  for (const k of Object.keys(inserted)) delete inserted[k];
  updated.length = 0;
});

describe("approving a queued item", () => {
  it("stores a propustka as proof, ticket and the pupil's own levels, then closes the item", async () => {
    await approveItem(
      "t1",
      {
        ...base,
        id: "p1",
        kind: "propustka",
        student_id: "s1",
        lesson_id: "l1",
        sheet_code: "abc123def456",
        payload: { levels: { c1: "T", c2: null }, pupil_comment: " Co mi pomohlo: obrázek ", unclear: "" },
      },
      lessons,
    );
    expect(inserted.proofs_of_learning[0]).toMatchObject({ lesson_id: "l1", file_url: "t1/p.jpg", note: "Co mi pomohlo: obrázek" });
    expect(inserted.proof_students[0]).toEqual({ proof_id: "proofs_of_learning-1", student_id: "s1" });
    expect(inserted.exit_tickets[0]).toMatchObject({ student_id: "s1", source: "self_paper", sheet_code: "abc123def456", confirmed_by_teacher: true });
    expect(inserted.criterion_assessments).toEqual([
      expect.objectContaining({ criterion_id: "c1", level: "T", source: "self_paper", exit_ticket_id: "exit_tickets-1" }),
    ]);
    expect(updated[0]).toMatchObject({ table: "pending_items", status: "approved", student_id: "s1" });
  });

  it("stores each filled lesson of a book page and adds the pupil's own goal to the last", async () => {
    await approveItem(
      "t1",
      {
        ...base,
        id: "p2",
        kind: "kniha",
        student_id: "s1",
        lesson_id: "l1",
        sheet_code: "k",
        payload: {
          entries: [
            { lesson_id: "l1", levels: { c1: "C" }, date: "3. 10.", pupil_comment: "" },
            { lesson_id: "l2", levels: {}, date: "", pupil_comment: "Co mi pomohlo: Eva" },
          ],
          own_goal: "Poznám stromy.",
          unclear: "",
        },
      },
      lessons,
    );
    expect(inserted.exit_tickets.map((t) => t.lesson_id)).toEqual(["l1", "l2"]);
    expect(inserted.exit_tickets[1].pupil_comment).toBe("Co mi pomohlo: Eva\nMůj cíl na příště: Poznám stromy.");
    expect(inserted.criterion_assessments).toHaveLength(1);
  });

  it("stores the pages of a scan as proofs of the pupil and never without a pupil", async () => {
    const scan = {
      ...base,
      id: "p3",
      kind: "sken" as const,
      lesson_id: "l1",
      sheet_code: null,
      payload: { file_paths: ["t1/a.jpg", "t1/b.jpg"], title: "Pracovní list", note: "", unclear: "" },
    };
    await expect(approveItem("t1", { ...scan, student_id: null }, lessons)).rejects.toThrow(/žáka/);
    await approveItem("t1", { ...scan, student_id: "s2" }, lessons);
    expect(inserted.proofs_of_learning.map((p) => p.title)).toEqual(["Pracovní list (1/2)", "Pracovní list (2/2)"]);
    expect(inserted.proof_students.map((p) => p.student_id)).toEqual(["s2", "s2"]);
    expect(inserted.criterion_assessments).toBeUndefined();
  });
});

describe("approving voice notes and pupils' photos", () => {
  it("stores a voice proof for every pupil with names back and the teacher's level", async () => {
    await approveItem(
      "t1",
      {
        ...base,
        id: "h1",
        kind: "hlas",
        student_id: "s1",
        lesson_id: "l1",
        sheet_code: null,
        class_id: null,
        payload: { transcript: "Modrá vydra ukázala kořen.", student_ids: ["s1", "s2"], criterion_id: "c1", level: "T", note: "" },
      },
      lessons,
    );
    expect(inserted.proofs_of_learning[0]).toMatchObject({ type: "voice", file_url: "t1/p.jpg", note: "Přepis: Modrá vydra ukázala kořen." });
    expect(inserted.proof_students.map((p) => p.student_id)).toEqual(["s1", "s2"]);
    expect(inserted.criterion_assessments).toEqual([
      expect.objectContaining({ student_id: "s1", criterion_id: "c1", level: "T", source: "teacher" }),
      expect.objectContaining({ student_id: "s2", criterion_id: "c1", level: "T", source: "teacher" }),
    ]);
  });

  it("stores a pupil's photo as a proof of that pupil, without a level", async () => {
    await approveItem(
      "t1",
      { ...base, id: "f1", kind: "foto", student_id: "s1", lesson_id: "l1", sheet_code: null, payload: { session_id: "ss1", note: "Moje mapa" } },
      lessons,
    );
    expect(inserted.proofs_of_learning[0]).toMatchObject({ type: "camera", note: "Moje mapa", lesson_id: "l1" });
    expect(inserted.proof_students).toEqual([{ proof_id: "proofs_of_learning-1", student_id: "s1" }]);
    expect(inserted.criterion_assessments).toBeUndefined();
  });
});

describe("splitting a scan by pupil", () => {
  const page = (file: string, student: string | null, continues = false): ScanPage => ({
    file_path: file,
    student_id: student,
    read_name: "",
    continues,
    summary: "",
    unclear: "",
  });

  it("keeps a pupil's pages together and continuation pages with the previous pupil", () => {
    const groups = groupScanPages([page("1", "a"), page("2", null, true), page("3", "b"), page("4", "b"), page("5", null, false)]);
    expect(groups.map((g) => g.map((p) => p.file_path))).toEqual([["1", "2"], ["3", "4"], ["5"]]);
  });

  it("joins the pupil's two lines like the online propustka", () => {
    expect(joinPupilLines(" obrázek ", "")).toBe("Co mi pomohlo: obrázek");
    expect(joinPupilLines("", "")).toBe("");
  });
});
