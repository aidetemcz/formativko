import { describe, expect, it, vi } from "vitest";
import { generateLessonContent, runQueue, type GenerationDeps } from "./lessonGeneration";

const lesson = { id: "l1", title: "Části rostliny", description: "Pozorujeme rostlinu.", rvp_outcome: "PRV-PRV-001-ZV5-001 Popisuje rostliny." };
const ctx = { subject: "Prvouka", grade: "3. ročník" };

function deps(over: Partial<GenerationDeps> = {}): GenerationDeps {
  return {
    invoke: vi.fn(async (name) =>
      name === "formulate-goal"
        ? { data: { goals: [{ teacher: "Cíl", pupil: "Učím se", level: 2, process: "integrace", dimension: "deklarativni-znalosti", success_criterion: "Žák vysvětlí…" }] }, error: null }
        : { data: { criteria: [{ teacher: "K1", pupil: "P1", scale: { J: "j", C: "c", T: "t", U: "u" }, svp_variants: [] }] }, error: null },
    ),
    saveGoal: vi.fn(async () => "g1"),
    saveCriteria: vi.fn(async () => {}),
    ...over,
  };
}

describe("generateLessonContent", () => {
  it("treats an uncoded outcome from the plan as ŠVP and still picks one from RVP", async () => {
    const saveRvp = vi.fn(async () => {});
    const d = deps({
      saveRvp,
      invoke: vi.fn(async (name) =>
        name === "formulate-goal"
          ? { data: { goals: [{ teacher: "Cíl", pupil: "Násobím", level: 1 }], rvpOutcome: "MAT-MAT-001-ZV5-001 Řeší problémy." }, error: null }
          : { data: { criteria: [{ teacher: "K1", pupil: "P1", scale: {}, svp_variants: [] }] }, error: null },
      ),
    });
    await generateLessonContent({ ...lesson, rvp_outcome: "Písemné algoritmy násobení" }, ctx, d);
    expect(d.invoke).toHaveBeenNthCalledWith(1, "formulate-goal", {
      body: expect.objectContaining({ rvpOutcome: "", pickRvp: true, context: expect.stringContaining("výstup ŠVP: Písemné algoritmy násobení") }),
    });
    expect(saveRvp).toHaveBeenCalledWith("l1", "MAT-MAT-001-ZV5-001 Řeší problémy.", "Písemné algoritmy násobení");
  });

  it("picks an RVP outcome for a lesson without one and saves it", async () => {
    const saveRvp = vi.fn(async () => {});
    const d = deps({
      saveRvp,
      invoke: vi.fn(async (name) =>
        name === "formulate-goal"
          ? { data: { goals: [{ teacher: "Cíl", pupil: "Pojmenuji", level: 1 }], rvpOutcome: "PRV-1 Pojmenuje části rostlin." }, error: null }
          : { data: { criteria: [{ teacher: "K1", pupil: "P1", scale: {}, svp_variants: [] }] }, error: null },
      ),
    });
    await generateLessonContent({ ...lesson, rvp_outcome: null }, ctx, d);
    expect(d.invoke).toHaveBeenNthCalledWith(1, "formulate-goal", {
      body: expect.objectContaining({ pickRvp: true, rvpContext: "Části rostliny\nPozorujeme rostlinu." }),
    });
    expect(saveRvp).toHaveBeenCalledWith("l1", "PRV-1 Pojmenuje části rostlin.", null);
  });

  it("asks for the goal from the lesson, then criteria from the goal, and saves both", async () => {
    const d = deps();
    await generateLessonContent(lesson, ctx, d);
    expect(d.invoke).toHaveBeenNthCalledWith(1, "formulate-goal", {
      body: { context: "Části rostliny — Pozorujeme rostlinu.", rvpOutcome: "PRV-PRV-001-ZV5-001 Popisuje rostliny.", subject: "Prvouka", grade: "3. ročník" },
    });
    expect(d.saveGoal).toHaveBeenCalledWith("l1", expect.objectContaining({ teacher: "Cíl", pupil: "Učím se", level: 2 }));
    // The criteria are derived from the goal's process (assistant 02).
    expect(d.invoke).toHaveBeenNthCalledWith(2, "generate-criteria", {
      body: {
        goal: "Cíl",
        subject: "Prvouka",
        grade: "3. ročník",
        level: 2,
        process: "integrace",
        dimension: "deklarativni-znalosti",
        successCriterion: "Žák vysvětlí…",
        scale: "jctu",
      },
    });
    expect(d.saveCriteria).toHaveBeenCalledWith("g1", [
      { teacher: "K1", pupil: "P1", scale: { J: "j", C: "c", T: "t", U: "u" }, svp_variants: [] },
    ]);
  });

  it("stops and reports when the model fails", async () => {
    const d = deps({ invoke: vi.fn(async () => ({ data: null, error: new Error("Přetíženo") })) });
    await expect(generateLessonContent(lesson, ctx, d)).rejects.toThrow("Přetíženo");
    expect(d.saveGoal).not.toHaveBeenCalled();
  });
});

describe("runQueue", () => {
  it("reports each item and carries on past a failure", async () => {
    const log: string[] = [];
    await runQueue(
      [{ id: "a" }, { id: "b" }, { id: "c" }],
      async (i) => {
        if (i.id === "b") throw new Error("x");
      },
      (id, status) => log.push(`${id}:${status}`),
      1,
    );
    expect(log).toEqual(["a:waiting", "b:waiting", "c:waiting", "a:running", "a:done", "b:running", "b:error", "c:running", "c:done"]);
  });
});

describe("generator steps (v3)", () => {
  const flow = { model: "eur", why: "", minutes: 45, phases: [], materials: [], watch_out: [], exit_ticket: "", merrill_check: [] };

  it("picks concepts first, gives them to the goal and the course of the lesson, and saves all", async () => {
    const invoke = vi.fn(async (name: string) => {
      if (name === "concepts") return { data: { concepts: [{ id: "M-1", nazev: "Procento", promptText: "Procento: setina celku." }] }, error: null };
      if (name === "formulate-goal") return { data: { goals: [{ teacher: "Cíl", pupil: "Učím se", level: 3, contexts: ["obchod"] }] }, error: null };
      if (name === "lesson-flow") return { data: { flow }, error: null };
      return { data: { criteria: [{ teacher: "K1", pupil: "P1", scale: { J: "j", C: "c", T: "t", U: "u" } }] }, error: null };
    });
    const saveConcepts = vi.fn(async () => {});
    const saveFlow = vi.fn(async () => {});
    const result = await generateLessonContent(
      { ...lesson, topic: "Procenta", textbook: "Matematika 7" },
      { subject: "Matematika", grade: "7. ročník", minutes: 90, levelsSoFar: [1, 2] },
      deps({ invoke, saveConcepts, saveFlow }),
    );
    expect(result.level).toBe(3);
    expect(saveConcepts).toHaveBeenCalledWith("l1", ["M-1"]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const bodyOf = (name: string) => (invoke.mock.calls as unknown as [string, { body: Record<string, any> }][]).find((c) => c[0] === name)![1].body;
    const goalBody = bodyOf("formulate-goal");
    expect(goalBody.context).toContain("Procento: setina celku.");
    expect(goalBody.context).toContain("Předchozí lekce tohoto plánu mají cíle na úrovních: 1 Vybavování, 2 Porozumění");
    const flowBody = bodyOf("lesson-flow");
    expect(flowBody).toMatchObject({ goal: "Cíl", criteria: ["K1"], minutes: 90, textbook: "Matematika 7", contexts: ["obchod"] });
    expect(saveFlow).toHaveBeenCalledWith("l1", flow);
  });

  it("goes on without concepts when the map does not answer", async () => {
    const invoke = vi.fn(async (name: string) =>
      name === "concepts"
        ? { data: null, error: new Error("mapa nedostupná") }
        : name === "formulate-goal"
          ? { data: { goals: [{ teacher: "Cíl", pupil: "P", level: 2 }] }, error: null }
          : { data: { criteria: [{ teacher: "K1", pupil: "P1", scale: {} }] }, error: null },
    );
    const saveConcepts = vi.fn(async () => {});
    await generateLessonContent(lesson, ctx, deps({ invoke, saveConcepts }));
    expect(saveConcepts).not.toHaveBeenCalled();
  });
});
