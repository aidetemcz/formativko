// @vitest-environment node
/**
 * The methodology endpoints end to end, with a fake model and a fake
 * database: what the model is sent, and what the teacher gets back.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const TEACHER = "t1";

/** Rows per table the fake Supabase client returns (filters are not simulated). */
let tables: Record<string, unknown[]> = {};
/** Rows the endpoints inserted, per table. */
let inserted: Record<string, unknown[]> = {};
/** Files the endpoints stored. */
let uploaded: { path: string; data: Buffer }[] | undefined;
/** What the transcription model "hears". */
let spoken = "";

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: TEACHER } }, error: null }) },
    storage: {
      from: () => ({
        download: async (path: string) => ({ data: new Blob([new Uint8Array(2000)], { type: "audio/webm" }), error: null, path }),
        upload: async (path: string, data: Buffer) => {
          (uploaded ??= []).push({ path, data });
          return { error: null };
        },
      }),
    },
    from: (table: string) => {
      const rows = () => tables[table] ?? [];
      const builder: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in", "not", "order", "limit"]) builder[m] = () => builder;
      builder.single = async () => ({ data: rows()[0] ?? null });
      builder.maybeSingle = async () => ({ data: rows()[0] ?? null });
      builder.insert = (value: unknown) => {
        (inserted[table] ??= []).push(...(Array.isArray(value) ? value : [value]));
        builder.single = async () => ({ data: { id: `${table}-new` }, error: null });
        builder.then = (resolve: (v: unknown) => void) => resolve({ data: null, error: null });
        return builder;
      };
      builder.then = (resolve: (v: unknown) => void) => resolve({ data: rows(), count: rows().length });
      return builder;
    },
  }),
}));

/** Model answers keyed by schema name, and every request the model got. */
const answers: Record<string, unknown> = {};
let sent: { schema: string; system: string; user: string }[] = [];

beforeEach(() => {
  process.env.OPENAI_API_KEY = "test";
  process.env.SUPABASE_URL = "https://db.test";
  process.env.SUPABASE_ANON_KEY = "anon";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
  sent = [];
  inserted = {};
  uploaded = undefined;
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    if (String(url).includes("/audio/transcriptions")) return new Response(JSON.stringify({ text: spoken }));
    const body = JSON.parse(init.body);
    const schema = body.response_format.json_schema.name;
    sent.push({ schema, system: body.messages[0].content, user: body.messages[1].content });
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answers[schema]) } }] }));
  });
});

afterEach(() => vi.unstubAllGlobals());

function fakeRes() {
  const res = {
    statusCode: 0,
    body: "",
    setHeader: () => res,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    send(text: string) {
      res.body = text;
      return res;
    },
    json(value: unknown) {
      res.body = JSON.stringify(value);
      return res;
    },
    end: () => res,
  };
  return res;
}

async function call(endpoint: string, body: unknown) {
  const { default: handler } = await import(`../${endpoint}.ts`);
  const res = fakeRes();
  await handler(
    { method: "POST", url: `/api/${endpoint}`, headers: { host: "x", authorization: "Bearer token" }, body } as never,
    res as never,
  );
  return { status: res.statusCode, body: JSON.parse(res.body) };
}

const REVIEW = {
  comments: ["Věta o snaze popisuje domněnku."],
  went_well: [],
  language_errors: [{ wrong: "Modrá vydra píšou", fix: "Modrá vydra píše", why: "shoda podmětu s přísudkem" }],
  offers: ["1. Proč popisovat projevy"],
};

describe("formulate-goal", () => {
  it("returns up to three goal variants for teacher and pupil", async () => {
    answers.vyukove_cile = {
      goals: [1, 2, 3, 4].map((i) => ({ teacher: `Cíl ${i}`, pupil: `Dnes se učím ${i}`, competences: [] })),
    };
    const { status, body } = await call("formulate-goal", {
      context: "Měkké hlásky",
      subject: "Český jazyk",
      className: "2.A",
    });
    expect(status).toBe(200);
    expect(body.goals).toHaveLength(3);
    expect(sent[0].user).toContain("Ročník: 2. ročník");
  });

  it("asks for a topic before calling the model", async () => {
    const { status } = await call("formulate-goal", { subject: "Matematika" });
    expect(status).toBe(400);
    expect(sent).toHaveLength(0);
  });

  it("returns the goal on the New Taxonomy and drops a process from another level", async () => {
    answers.vyukove_cile = {
      goals: [
        {
          teacher: "Žák vysvětlí, co rostlina při fotosyntéze potřebuje a co vytváří.",
          pupil: "Učím se vysvětlit, co rostlina potřebuje k fotosyntéze.",
          level: 2,
          process: "integrace",
          dimension: "deklarativni-znalosti",
          contexts: ["pokojová rostlina", "obilné pole", "školní zahrada", "čtvrtý navíc"],
          success_criterion: "Žák vlastními slovy vysvětlí…",
          competences: [{ name: "kompetence k učení", evidence: "propojuje poznatky" }],
          why: "",
        },
        { teacher: "Žák porovná…", pupil: "", level: 2, process: "porovnavani", dimension: "x", contexts: [], success_criterion: "", competences: [], why: "" },
      ],
    };
    const { body } = await call("formulate-goal", { context: "Fotosyntéza", subject: "Přírodopis", grade: "6. ročník", level: 2 });
    expect(body.goals[0]).toMatchObject({ level: 2, process: "integrace", dimension: "deklarativni-znalosti", contexts: ["pokojová rostlina", "obilné pole", "školní zahrada"] });
    expect(body.goals[1]).toMatchObject({ level: 2, process: null, dimension: null });
    expect(sent[0].user).toContain("Požadovaná úroveň: 2");
  });

  it("picks the RVP outcome of a lesson worked out in the chat, then writes its goal", async () => {
    const { searchRvp } = await import("./mapa.js");
    const outcome = (await searchRvp({ subject: "Informatika", stage: "2", limit: 120 })).outcomes[0];
    answers.vyber_vystupu = { code: outcome.code, why: "Žáci čtou data z jízdního řádu." };
    answers.vyukove_cile = { goals: [{ teacher: "Žák získá z jízdního řádu informace.", pupil: "Získám…", competences: [] }] };
    const { status, body } = await call("formulate-goal", {
      mode: "lesson",
      subject: "Informatika",
      grade: "7. ročník",
      lesson: "Dostaň se tam včas\nDvojice plánují cestu autobusem: jeden má mapu, druhý jízdní řád.",
    });
    expect(status).toBe(200);
    expect(sent.map((r) => r.schema)).toEqual(["vyber_vystupu", "vyukove_cile"]);
    expect(body.rvpOutcome).toBe(`${outcome.code} ${outcome.text}`);
    expect(sent[1].user).toContain(outcome.code);
    expect(sent[1].user).toContain("jeden má mapu");
    expect(body.goals[0].teacher).toBe("Žák získá z jízdního řádu informace.");
  });

  it("checks the teacher's own goal", async () => {
    answers.kontrola_cile = {
      level: 2,
      process: "integrace",
      dimension: "deklarativni-znalosti",
      estimate: true,
      verdict: "upravit",
      issues: ["„pochopit“ nejde pozorovat"],
      suggestions: [{ teacher: "Žák vysvětlí princip přenosu dat internetem.", pupil: "Učím se vysvětlit…", level: 2, process: "integrace", dimension: "deklarativni-znalosti" }],
      note: "",
    };
    const { body } = await call("formulate-goal", { mode: "check", goal: "Žák dokáže pochopit, jak funguje internet.", subject: "Informatika" });
    expect(body).toMatchObject({ level: 2, process: "integrace", estimate: true, verdict: "upravit", issues: ["„pochopit“ nejde pozorovat"] });
    expect(body.suggestions[0].teacher).toBe("Žák vysvětlí princip přenosu dat internetem.");
    expect(sent[0].schema).toBe("kontrola_cile");
  });
});

describe("generate-criteria", () => {
  const criterion = {
    teacher: "Žák rozliší Ď, Ť, Ň.",
    pupil: "Poznám Ď, Ť, Ň.",
    scale: { J: "j", C: "č", T: "t", U: "ú" },
    behaviour: false,
    svp_variants: [{ need: "x", text: "y", reason: "z" }],
  };
  const analysis = { level: 1, process: "rozpoznani", dimension: "deklarativni-znalosti" };

  it("returns one criterion with its scale and drops unasked SVP variants", async () => {
    answers.kriteria_hodnoceni = { analysis, warnings: ["Cíl spojuje dva procesy."], criteria: [criterion, criterion, criterion, criterion] };
    const { body } = await call("generate-criteria", { goal: "Rozliší měkké hlásky." });
    expect(body.criteria).toHaveLength(1);
    expect(body.criteria[0].scale).toEqual({ J: "j", C: "č", T: "t", U: "ú" });
    expect(body.analysis).toEqual(analysis);
    expect(body.warnings).toEqual(["Cíl spojuje dva procesy."]);
    expect(body.criteria[0].svp_variants).toEqual([]);
    expect(sent[0].system).toContain("přesně jedno kritérium");
  });

  it("keeps SVP variants when the teacher ticked a need", async () => {
    answers.kriteria_hodnoceni = { analysis, warnings: [], criteria: [criterion] };
    const { body } = await call("generate-criteria", { goal: "Rozliší měkké hlásky.", svpNeeds: ["dyslexie"] });
    expect(body.criteria[0].svp_variants).toHaveLength(1);
    expect(sent[0].system).toContain("Klasifikace SVP");
  });
});

describe("generate-evaluation", () => {
  beforeEach(() => {
    tables = {
      students: [
        { id: "s1", first_name: "Adam", last_name: "Novák", nickname: "Modrá vydra", task_approach: "nizka_sebeduvera", needs_text: "Při psaní potřebuje víc času, pomáhá mu Eva Černá.", notes: "Adam pracuje s Evou Černou." },
        { first_name: "Eva", last_name: "Černá", nickname: "Šedá sova" },
      ],
      proof_students: [
        { proof_id: "p1", proofs_of_learning: { id: "p1", title: "Nákres Adamovy rostliny", type: "camera", date: "2026-09-18", note: "Adam popsal kořen.", lesson_id: null } },
      ],
      evaluations: [],
      current_criterion_levels: [{ id: "a1", criterion_id: "c1", source: "teacher", level: "T", assessed_at: "2026-09-20T10:00:00Z" }],
      evaluation_criteria: [{ id: "c1", teacher_text: "Popíše části rostliny.", description: "", goal_id: "g1", educational_goals: { title: "Rostliny" } }],
      lessons: [],
    };
    answers.slovni_hodnoceni = {
      sentences: [
        { text: "Modrá vydra, části rostliny už popíšeš téměř samostatně.", sources: ["U1", "D1"] },
        { text: "Zkus příště pojmenovat i květ.", sources: [] },
      ],
      recommendations_outside: ["Procvičovat pojmenování květu."],
      to_verify: ["Jak Modrá vydra pracuje ve skupině"],
    };
    answers.radce = REVIEW;
  });

  it("never sends a real name to the model", async () => {
    const { status } = await call("generate-evaluation", { studentId: "s1", evalType: "prubezna", className: "3.A", includeNotes: true });
    expect(status).toBe(200);
    // Pupil data travels in the user message; the system prompt is the fixed
    // methodology (which quotes its own authors, "Eva Nečasová" among them).
    const everything = sent.map((s) => s.user).join("\n");
    expect(everything).not.toMatch(/Adam|Novák|Eva|Černou/);
    expect(everything).toContain("Modrá vydra");
    expect(everything).toContain("Šedá sova");
    // Needs only when ticked.
    expect(everything).not.toContain("víc času");
  });

  it("sends needs (the choice and the teacher's words, pseudonymised) and notes only when ticked", async () => {
    await call("generate-evaluation", { studentId: "s1", evalType: "prubezna", includeSvp: true });
    const user = sent.map((s) => s.user).join("\n");
    expect(user).toContain("Potřeby ve výuce: potřebuje větší podporu; slovy učitele: Při psaní potřebuje víc času, pomáhá mu Šedá sova.");
    expect(user).not.toContain("Poznámky učitele");
  });

  it("returns the text with the first name, its sources and the Rádce's comments", async () => {
    const { body } = await call("generate-evaluation", { studentId: "s1", evalType: "prubezna" });
    expect(body.text).toBe("Adam, části rostliny už popíšeš téměř samostatně. Zkus příště pojmenovat i květ.");
    expect(body.sentences[0]).toEqual({
      text: "Adam, části rostliny už popíšeš téměř samostatně.",
      proofIds: ["p1"],
      assessmentIds: ["a1"],
    });
    expect(body.review.comments).toEqual(REVIEW.comments);
    // Language errors come apart, with the pupil's name back.
    expect(body.review.language_errors).toEqual([{ wrong: "Adam píšou", fix: "Adam píše", why: "shoda podmětu s přísudkem" }]);
    expect(body.toVerify).toEqual(["Jak Adam pracuje ve skupině"]);
    // Running feedback keeps its next steps in the text.
    expect(body.recommendationsOutside).toEqual([]);
    // The Rádce read the draft before the name came back.
    expect(sent.find((s) => s.schema === "radce")!.user).toContain("Modrá vydra, části rostliny");
  });

  it("moves next steps out of a school report", async () => {
    const { body } = await call("generate-evaluation", { studentId: "s1", evalType: "vysvedceni" });
    expect(body.mode).toBe("certificate");
    expect(body.recommendationsOutside).toEqual(["Procvičovat pojmenování květu."]);
    expect(sent[0].system).toContain("Režim: text na vysvědčení");
  });

  it("with a subject chosen, writes only from that subject's proofs and levels", async () => {
    tables.proof_students.push({
      proof_id: "p2",
      proofs_of_learning: { id: "p2", title: "Slovní úloha", type: "text", date: "2026-09-19", note: "", lesson_id: "l-mat" },
    });
    (tables.proof_students[0] as { proofs_of_learning: { lesson_id: string } }).proofs_of_learning.lesson_id = "l-prv";
    tables.lessons = [
      { id: "l-prv", title: "Rostliny", observation_focus: "", subject_id: "prv" },
      { id: "l-mat", title: "Zlomky", observation_focus: "", subject_id: "mat" },
    ];
    (tables.evaluation_criteria[0] as { educational_goals: Record<string, unknown> }).educational_goals.subject_id = "mat";
    const { body } = await call("generate-evaluation", { studentId: "s1", subjectId: "prv", subject: "Prvouka" });
    expect(body.sourceProofs.map((p: { id: string }) => p.id)).toEqual(["p1"]);
    const user = sent.find((s) => s.schema === "slovni_hodnoceni")!.user;
    expect(user).not.toContain("Slovní úloha");
    expect(user).not.toContain("Popíše části rostliny");
    expect(user).toContain("Prvouka");
  });

  it("answers without the model when there is nothing to write from", async () => {
    tables.proof_students = [];
    tables.current_criterion_levels = [];
    const { body } = await call("generate-evaluation", { studentId: "s1" });
    expect(body.noProofs).toBe(true);
    expect(sent).toHaveLength(0);
  });
});

describe("check-evaluation", () => {
  it("pseudonymises the teacher's text and returns at most four comments", async () => {
    tables = { students: [{ id: "s1", first_name: "Adam", last_name: "Novák", nickname: "Modrá vydra" }] };
    answers.radce = { comments: ["a", "b", "c", "d", "e"], went_well: [], language_errors: [], offers: [] };
    const { body } = await call("check-evaluation", {
      text: "Adame, umíš násobilku a mám radost.",
      studentId: "s1",
      mode: "certificate",
    });
    expect(sent[0].user).not.toContain("Adam");
    expect(body.comments).toHaveLength(4);
    expect(body.style_issues.map((i: { rule: string }) => i.rule)).toEqual(["umis", "emoce"]);
  });
});

describe("plan-rows", () => {
  it("reads pasted text into lessons and cleans up what the model returns", async () => {
    answers.radky_planu = {
      rows: [
        { month: "září", title: "Části rostliny", description: "Pozorujeme.", hours: 1, rvp_outcome: "" },
        { month: "Září!", title: "Semínko", description: "", hours: 0, rvp_outcome: "" },
        { month: "říjen", title: "  ", description: "", hours: 1, rvp_outcome: "" },
      ],
    };
    const { status, body } = await call("plan-rows", { text: "září: části rostliny, semínko", hoursPerLesson: 1 });
    expect(status).toBe(200);
    expect(body.rows).toEqual([
      { month: "září", title: "Části rostliny", description: "Pozorujeme.", hours: 1, rvp_outcome: "" },
      { month: "", title: "Semínko", description: "", hours: 1, rvp_outcome: "" },
    ]);
    expect(JSON.stringify(sent[0].user)).toContain("září: části rostliny");
  });

  it("refuses a file that is not in the teacher's own storage", async () => {
    const { status, body } = await call("plan-rows", { fileUrl: "https://evil.example/plan.pdf" });
    expect(status).toBe(400);
    expect(body.error).toMatch(/Neplatný odkaz/);
    expect(sent).toHaveLength(0);
  });

  it("asks for a plan when there is none", async () => {
    const { status } = await call("plan-rows", {});
    expect(status).toBe(400);
  });

  it("reads a thematic plan into weekly rows for the generator", async () => {
    answers.podklad_planu = {
      kind: "tp",
      subject: "Matematika",
      grade: "1.",
      summary: "Tematický plán matematiky pro 1. ročník.",
      rows: [
        { month: "září", week: "1", topic: " Vyjádření počtu ", svp_end: "Čísla 1–20", textbook: "Hravá matematika 1" },
        { month: "září", week: "2", topic: "", svp_end: "", textbook: "" },
      ],
      outcomes: [],
    };
    const { status, body } = await call("plan-rows", { mode: "source", text: "září | 1 | Vyjádření počtu" });
    expect(status).toBe(200);
    expect(body.kind).toBe("tp");
    expect(body.rows).toEqual([{ month: "září", week: "1", topic: "Vyjádření počtu", svp_end: "Čísla 1–20", textbook: "Hravá matematika 1" }]);
  });

  it("splits chosen rows into the number of lessons asked for", async () => {
    answers.struktura_lekci = {
      lessons: [
        { title: "Počítáme do tří", topic: "Čísla", month: "září", week: "1", description: "", svp_outcome: "", rvp_outcome: "", textbook: "" },
        { title: "Číslice 1 a 2", topic: "Čísla", month: "září", week: "2", description: "", svp_outcome: "", rvp_outcome: "", textbook: "" },
        { title: "Navíc", topic: "", month: "", week: "", description: "", svp_outcome: "", rvp_outcome: "", textbook: "" },
      ],
    };
    const { body } = await call("plan-rows", {
      mode: "structure",
      count: 2,
      rows: [{ month: "září", week: "1", topic: "Vyjádření počtu" }],
    });
    expect(body.lessons.map((l: { title: string }) => l.title)).toEqual(["Počítáme do tří", "Číslice 1 a 2"]);
    expect(sent.at(-1).system).toContain("přesně 2 lekce");
  });
});

describe("extract-names", () => {
  async function upload(file: File) {
    const { default: handler } = await import("../extract-names.js");
    const form = new FormData();
    form.append("file", file);
    const req = new Request("https://x/api/extract-names", { method: "POST", body: form, headers: { authorization: "Bearer t" } });
    const body = Buffer.from(await req.arrayBuffer());
    const res = fakeRes();
    await handler(
      { method: "POST", url: "/api/extract-names", headers: { host: "x", authorization: "Bearer t", "content-type": req.headers.get("content-type")! }, body } as never,
      res as never,
    );
    return { status: res.statusCode, body: JSON.parse(res.body) };
  }

  it("sends a PDF as a file, not as an image", async () => {
    answers.jmena_zaku = { names: [{ first: " Adam ", last: "Bílý" }, { first: "", last: "" }] };
    const { status, body } = await upload(new File([new Uint8Array(200_000)], "trida.pdf", { type: "application/pdf" }));
    expect(status).toBe(200);
    expect(body.names).toEqual([{ first: "Adam", last: "Bílý" }]);
    const parts = sent[0].user as unknown as { type: string }[];
    expect(parts.map((p) => p.type)).toEqual(["text", "file"]);
  });

  it("sends a photo as an image", async () => {
    answers.jmena_zaku = { names: [] };
    await upload(new File([new Uint8Array(10)], "trida.jpg", { type: "image/jpeg" }));
    expect((sent[0].user as unknown as { type: string }[])[1].type).toBe("image_url");
  });
});

const SCALE = { J: "j", C: "č", T: "t", U: "ú" };
const LESSON = {
  id: "l1",
  title: "Části rostliny",
  class_id: "k1",
  teacher_id: TEACHER,
  lesson_goals: [
    {
      educational_goals: {
        title: "Popíše části rostliny.",
        pupil_text: "Popíšu části rostliny.",
        evaluation_criteria: [
          { id: "c2", pupil_text: "Pojmenuji květ.", scale: SCALE, position: 2 },
          { id: "c1", pupil_text: "Ukážu kořen.", scale: SCALE, position: 1 },
        ],
      },
    },
  ],
};
const CLASS = [
  { students: { id: "s1", first_name: "Adam", last_name: "Bílý", teacher_id: TEACHER } },
  { students: { id: "s2", first_name: "Eva", last_name: "Malá", teacher_id: TEACHER } },
  { students: { id: "x", first_name: "Cizí", last_name: "Žák", teacher_id: "other" } },
];
const TOKEN = "a".repeat(64);

describe("self-assessment", () => {
  beforeEach(() => {
    tables = {
      self_assessment_sessions: [
        { id: "ss1", teacher_id: TEACHER, lesson_id: "l1", expires_at: new Date(Date.now() + 3600_000).toISOString(), closed_at: null },
      ],
      lessons: [LESSON],
      class_students: CLASS,
    };
  });

  it("shows the lesson, its criteria in order and pupils as first name and initial", async () => {
    const { status, body } = await call("self-assessment", { action: "load", token: TOKEN });
    expect(status).toBe(200);
    expect(body.lesson).toEqual({ title: "Části rostliny", goal: "Popíšu části rostliny." });
    expect(body.criteria.map((c: { id: string }) => c.id)).toEqual(["c1", "c2"]);
    expect(body.pupils).toEqual([
      { id: "s1", label: "Adam B." },
      { id: "s2", label: "Eva M." },
    ]);
    expect(JSON.stringify(body)).not.toContain("Bílý");
  });

  it("stores the ticket and the steps as the pupil's self-assessment", async () => {
    const { status } = await call("self-assessment", {
      action: "submit",
      token: TOKEN,
      studentId: "s1",
      levels: { c1: "T", c2: "C", foreign: "U" },
      comment: "Květ mi dělá potíž.",
    });
    expect(status).toBe(200);
    expect(inserted.exit_tickets).toEqual([
      expect.objectContaining({ student_id: "s1", source: "self_qr", teacher_id: TEACHER, pupil_comment: "Květ mi dělá potíž." }),
    ]);
    expect(inserted.criterion_assessments).toEqual([
      expect.objectContaining({ criterion_id: "c1", level: "T", source: "self_qr", exit_ticket_id: "exit_tickets-new" }),
      expect.objectContaining({ criterion_id: "c2", level: "C", source: "self_qr" }),
    ]);
  });

  it("accepts only the steps of the criterion's own scale", async () => {
    const eduviaLesson = structuredClone(LESSON);
    for (const c of eduviaLesson.lesson_goals[0].educational_goals.evaluation_criteria) (c as Record<string, unknown>).level_scale = "eduvia";
    tables.lessons = [eduviaLesson];
    const loaded = await call("self-assessment", { action: "load", token: TOKEN });
    expect(loaded.body.criteria[0].level_scale).toBe("eduvia");
    await call("self-assessment", { action: "submit", token: TOKEN, studentId: "s1", levels: { c1: "BP", c2: "U" } });
    expect(inserted.criterion_assessments).toEqual([expect.objectContaining({ criterion_id: "c1", level: "BP" })]);
  });

  it("refuses a pupil from outside the class", async () => {
    const { status } = await call("self-assessment", { action: "submit", token: TOKEN, studentId: "x", levels: { c1: "T" } });
    expect(status).toBe(400);
    expect(inserted.exit_tickets).toBeUndefined();
  });

  it("gives a pupil their own approved criteria only after they pick their name", async () => {
    tables.lesson_individualizations = [
      {
        goal_pupil: "Ukážu kořen a list.",
        criteria: [
          { criterion_id: "c1", pupil_text: "Ukážu kořen na obrázku.", scale_texts: { T: "Ukážu ho sám." } },
          { criterion_id: "foreign", pupil_text: "Cizí." },
        ],
      },
    ];
    const loaded = await call("self-assessment", { action: "load", token: TOKEN });
    expect(JSON.stringify(loaded.body)).not.toContain("Ukážu kořen na obrázku.");
    const { status, body } = await call("self-assessment", { action: "pupil", token: TOKEN, studentId: "s1" });
    expect(status).toBe(200);
    expect(body).toEqual({ goal: "Ukážu kořen a list.", criteria: { c1: { text: "Ukážu kořen na obrázku.", scale: { T: "Ukážu ho sám." } } } });
    const outsider = await call("self-assessment", { action: "pupil", token: TOKEN, studentId: "x" });
    expect(outsider.status).toBe(400);
  });

  it("gives nothing extra to a pupil without an individualization", async () => {
    const { body } = await call("self-assessment", { action: "pupil", token: TOKEN, studentId: "s2" });
    expect(body).toEqual({ goal: null, criteria: {} });
  });

  it("refuses a closed session and a malformed token", async () => {
    (tables.self_assessment_sessions[0] as { closed_at: string }).closed_at = new Date().toISOString();
    const closed = await call("self-assessment", { action: "load", token: TOKEN });
    expect(closed.status).toBe(400);
    expect(closed.body.error).toMatch(/uzavřená/);
    const bad = await call("self-assessment", { action: "load", token: "../../x" });
    expect(bad.status).toBe(400);
  });
});

describe("read-paper", () => {
  const photo = `https://db.test/storage/v1/object/sign/proof-files/${TEACHER}/e.jpg?token=x`;
  const filePath = `${TEACHER}/e.jpg`;
  const pending = () => inserted.pending_items as Record<string, unknown>[];

  beforeEach(() => {
    tables = { lessons: [LESSON], class_students: CLASS, lesson_classes: [{ class_id: "k1", lesson_id: "l1", position: 1 }] };
    answers.papirova_propustka = {
      name: "Adam B",
      criteria: [
        { number: 1, level: "T" },
        { number: 2, level: "" },
      ],
      pupil_comment: " Co mi pomohlo: obrázek ",
      unclear: "",
    };
  });

  it("reads a propustka by its QR: the pupil comes from the code, the model reads no name", async () => {
    tables.print_sheets = [{ kind: "propustka", student_id: "s2", class_id: "k1", lesson_ids: ["l1"] }];
    tables.lesson_individualizations = [{ criteria: [{ criterion_id: "c1", pupil_text: "Ukážu kořen na obrázku." }] }];
    const { status, body } = await call("read-paper", { fileUrl: photo, filePath, code: "ABC123def456" });
    expect(status).toBe(200);
    expect(body).toMatchObject({ kind: "propustka", qr: true, matched: true });
    expect(sent[0].system).toContain("Žáka už aplikace zná z QR");
    // The pupil's own wording, as printed on the sheet.
    expect(sent[0].system).toContain("Ukážu kořen na obrázku.");
    expect(pending()[0]).toMatchObject({
      kind: "propustka",
      student_id: "s2",
      lesson_id: "l1",
      class_id: "k1",
      sheet_code: "abc123def456",
      needs_review: false,
      file_path: filePath,
      payload: { levels: { c1: "T", c2: null }, pupil_comment: "Co mi pomohlo: obrázek" },
    });
    expect(inserted.criterion_assessments).toBeUndefined();
  });

  it("matches a sheet without QR by name on the server and marks it for review", async () => {
    await call("read-paper", { fileUrl: photo, filePath, lessonId: "l1" });
    expect(pending()[0]).toMatchObject({ student_id: "s1", needs_review: true, sheet_code: null, payload: { read_name: "Adam B" } });
    expect(JSON.stringify(sent[0])).not.toContain("Malá");
  });

  it("reads a page of the progress book into one entry per lesson", async () => {
    tables.print_sheets = [{ kind: "kniha", student_id: "s1", class_id: "k1", lesson_ids: ["l1"] }];
    answers.stranka_knihy_pokroku = {
      entries: [{ number: 1, criteria: [{ number: 1, level: "C" }, { number: 2, level: "U" }], date: "3. 10.", helped: "kamarád", work_on: "" }],
      own_goal: "Chci poznat stromy.",
      unclear: "",
    };
    const { body } = await call("read-paper", { fileUrl: photo, filePath, code: "abc123def456" });
    expect(body.kind).toBe("kniha");
    expect(sent[0].system).toContain("Ostrůvek 1: Části rostliny");
    expect(pending()[0]).toMatchObject({
      kind: "kniha",
      student_id: "s1",
      payload: {
        entries: [{ lesson_id: "l1", levels: { c1: "C", c2: "U" }, date: "3. 10.", pupil_comment: "Co mi pomohlo: kamarád" }],
        own_goal: "Chci poznat stromy.",
      },
    });
  });

  it("returns whose scanned page it is without queueing anything yet", async () => {
    answers.stranka_skenu = { name: "Eva M.", continues: false, summary: "Pracovní list o rostlinách", unclear: "" };
    const { body } = await call("read-paper", { mode: "sken", fileUrl: photo, filePath, lessonId: "l1" });
    expect(body.page).toMatchObject({ student_id: "s2", read_name: "Eva M.", summary: "Pracovní list o rostlinách", continues: false });
    expect(inserted.pending_items).toBeUndefined();
  });

  it("refuses a photo outside the teacher's folder and a sheet without QR from nowhere", async () => {
    const foreign = await call("read-paper", {
      fileUrl: "https://db.test/storage/v1/object/sign/proof-files/other/e.jpg?token=x",
      filePath: "other/e.jpg",
      lessonId: "l1",
    });
    expect(foreign.status).toBe(400);
    const lost = await call("read-paper", { fileUrl: photo, filePath });
    expect(lost.status).toBe(400);
    expect(lost.body.error).toMatch(/QR/);
    expect(sent).toHaveLength(0);
  });
});

describe("lesson-flow", () => {
  it("returns the course of the lesson and drops evidence for criteria that do not exist", async () => {
    answers.prubeh_hodiny = {
      model: "5e",
      why: "Přírodní jev.",
      phases: [
        { name: "Zaujmout", minutes: 7, method: "fotka lesa", teacher: "ukáže", pupils: "píší nápady", level: 1, evidence: [{ criterion: 9, technique: "x" }] },
        { name: "Propustka", minutes: 5, method: "propustka", teacher: "rozdá", pupils: "vyplní", level: 5, evidence: [{ criterion: 1, technique: "propustka" }] },
      ],
      materials: ["fotka"],
      watch_out: [{ misconception: "Všechna zvířata spí.", return_in: "Vysvětlit" }],
      exit_ticket: "Ke všem kritériím.",
      merrill_check: [{ principle: "Problém", met: true, how: "proč les vypadá jinak" }],
    };
    const { status, body } = await call("lesson-flow", { goal: "Žák porovná…", criteria: ["K1"], subject: "Prvouka", grade: "3. ročník", minutes: 45 });
    expect(status).toBe(200);
    expect(body.flow.model).toBe("5e");
    expect(body.flow.phases[0].evidence).toEqual([]);
    expect(body.flow.phases[1].evidence).toEqual([{ criterion: 1, technique: "propustka" }]);
    expect(sent.at(-1).system).toContain("Ve fázích Zaujmout a Zkoumat učitel nevysvětluje");
    expect(sent.at(-1).user).toContain("Délka hodiny: 45 minut");
  });

  it("needs a goal and criteria", async () => {
    expect((await call("lesson-flow", { goal: "", criteria: ["K1"] })).status).toBe(400);
    expect((await call("lesson-flow", { goal: "Cíl", criteria: [] })).status).toBe(400);
  });
});

describe("journey-summary", () => {
  beforeEach(() => {
    tables = {
      students: [{ id: "s1", first_name: "Adam", last_name: "Novák", nickname: "Modrá vydra" }],
      class_students: [{ class_id: "k1", classes: { name: "3.A" } }],
      current_criterion_levels: [
        { criterion_id: "c1", source: "teacher", level: "C", level_scale: "jctu" },
        { criterion_id: "c1", source: "self_qr", level: "U", level_scale: "jctu" },
        { criterion_id: "c2", source: "teacher", level: "U", level_scale: "jctu" },
      ],
      lesson_classes: [
        {
          lessons: {
            title: "Adam a rostliny",
            lesson_goals: [{ educational_goals: { mk_level: 5, evaluation_criteria: [{ id: "c1", teacher_text: "Pojmenuje květ." }, { id: "c2", teacher_text: "Ukáže kořen." }] } }],
          },
        },
      ],
    };
    answers.cesta_uceni = { text: "Modrá vydra už ukáže kořen. Dál pojmenovat květ s obrázkem." };
  });

  it("writes from the levels under the nickname and gives the name back", async () => {
    const { status, body } = await call("journey-summary", { studentId: "s1" });
    expect(status).toBe(200);
    expect(body.text).toBe("Adam už ukáže kořen. Dál pojmenovat květ s obrázkem.");
    const user = sent.at(-1).user;
    expect(user).not.toMatch(/Adam|Novák/);
    expect(user).toContain("Pojmenuje květ. → Č (částečně osvojeno), sebehodnocení Ú (úplně osvojeno)");
    expect(user).toContain("(cíl na úrovni 5)");
    expect(sent.at(-1).system).toContain("nikdy o obsahu žákových pocitů");
  });
});

describe("individualize", () => {
  const lesson = {
    id: "l1",
    title: "Části rostliny",
    subjects: { name: "Prvouka" },
    lesson_classes: [{ classes: { name: "3.A" } }],
    lesson_goals: [
      {
        educational_goals: {
          title: "Žák popíše části rostliny.",
          pupil_text: "Učím se popsat rostlinu.",
          mk_level: 2,
          mk_process: "integrace",
          evaluation_criteria: [
            { id: "c2", teacher_text: "Vysvětlí funkci kořene.", pupil_text: "Vysvětlím kořen.", scale: null, level_scale: "jctu", position: 2 },
            { id: "c1", teacher_text: "Pojmenuje části.", pupil_text: "Pojmenuji části.", scale: null, level_scale: "jctu", position: 1 },
          ],
        },
      },
    ],
  };

  beforeEach(() => {
    tables = {
      lessons: [lesson],
      students: [
        { id: "s1", first_name: "Adam", last_name: "Novák", nickname: "Modrá vydra", task_approach: "nizka_sebeduvera", needs_text: "Při zápisu potřebuje víc času.", notes: "Adam píše pomalu." },
      ],
    };
    answers.individualizace = {
      goal_change: false,
      goal_teacher: "",
      goal_pupil: "",
      goal_warning: "",
      criteria: [
        { number: 1, teacher: "Pojmenuje části podle obrázku.", pupil: "Ukážu a pojmenuji části na obrázku.", scale: { J: "j", C: "c", T: "t", U: "u" }, reason: "Opora obrázkem." },
        { number: 7, teacher: "x", pupil: "x", scale: {}, reason: "" },
      ],
      support_notes: "Modrá vydra potřebuje na zápis víc času.",
      catalog_cards: ["4.10", "9.9"],
    };
  });

  it("works from the profile's needs, keeps the criterion id and gives the name back", async () => {
    const { status, body } = await call("individualize", { lessonId: "l1", studentId: "s1" });
    expect(status).toBe(200);
    expect(body.draft.criteria).toEqual([
      { criterion_id: "c1", teacher_text: "Pojmenuje části podle obrázku.", pupil_text: "Ukážu a pojmenuji části na obrázku.", scale_texts: { J: "j", C: "c", T: "t", U: "u" }, reason: "Opora obrázkem." },
    ]);
    expect(body.draft.support_notes).toBe("Adam potřebuje na zápis víc času.");
    // No groups in the profile any more, so no catalogue cards.
    expect(body.draft.catalog_cards).toEqual([]);
    const last = sent.at(-1);
    expect(last.system).toContain("Žák, který potřebuje podporu");
    expect(last.system).not.toContain("Karta 4.10");
    expect(last.user).toContain("Potřeby: potřebuje větší podporu; slovy učitele: Při zápisu potřebuje víc času.");
    expect(last.user).not.toMatch(/Adam|Novák/);
    // Notes only when ticked.
    expect(last.user).not.toContain("pomalu");
  });

  it("sends the teacher's note for this lesson with names swapped for nicknames", async () => {
    tables.lesson_individualizations = [{ teacher_note: "Adam pracuje nejlépe s Adamem Novákem u okna." }];
    await call("individualize", { lessonId: "l1", studentId: "s1" });
    const last = sent.at(-1);
    expect(last.user).toContain("Poznámka učitele k žákovi pro tuto lekci");
    expect(last.user).toContain("u okna");
    expect(last.user).not.toMatch(/Adam|Novák/);
  });

  it("refuses a pupil with standard support and no needs written down", async () => {
    Object.assign(tables.students[0], { task_approach: "bezna_podpora", needs_text: "" });
    const { status } = await call("individualize", { lessonId: "l1", studentId: "s1" });
    expect(status).toBe(400);
  });
});

describe("transcribe", () => {
  const PEOPLE = [
    { students: { id: "s1", first_name: "Adam", last_name: "Bílý", nickname: "Modrá vydra", teacher_id: TEACHER } },
    { students: { id: "s2", first_name: "Eva", last_name: "Malá", nickname: "Zelená sova", teacher_id: TEACHER } },
  ];
  beforeEach(() => {
    tables = { lessons: [LESSON], class_students: PEOPLE, lesson_classes: [{ class_id: "k1" }] };
    spoken = "Adam dnes správně ukázal kořen, řekl bych téměř.";
    answers.navrh_z_hlasu = { pupils: ["Modrá vydra"], criterion_number: 1, level: "T", note: "Modrá vydra ukázala kořen." };
  });

  it("replaces names before the model reads the transcript and queues the proposal", async () => {
    const { status, body } = await call("transcribe", { filePath: `${TEACHER}/n.webm`, mimeType: "audio/webm", lessonId: "l1" });
    expect(status).toBe(200);
    expect(body).toMatchObject({ pupils: 1, empty: false });
    expect(sent[0].user).toContain("Modrá vydra dnes správně ukázal kořen");
    expect(JSON.stringify(sent)).not.toContain("Adam");
    expect(inserted.pending_items[0]).toMatchObject({
      kind: "hlas",
      source: "voice",
      student_id: "s1",
      lesson_id: "l1",
      class_id: "k1",
      needs_review: true,
      payload: { student_ids: ["s1"], criterion_id: "c1", level: "T" },
    });
    expect(JSON.stringify(inserted.pending_items)).not.toContain("Adam");
  });

  it("keeps the pupils the teacher picked in the lesson", async () => {
    await call("transcribe", { filePath: `${TEACHER}/n.webm`, lessonId: "l1", classId: "k1", studentIds: ["s2", "stranger"] });
    expect(inserted.pending_items[0]).toMatchObject({ student_id: "s2", needs_review: false, payload: { student_ids: ["s2"] } });
  });

  it("refuses a recording outside the teacher's folder", async () => {
    const { status } = await call("transcribe", { filePath: "other/n.webm", lessonId: "l1" });
    expect(status).toBe(400);
    expect(inserted.pending_items).toBeUndefined();
  });
});

describe("pupil-upload", () => {
  const SESSION = { id: "ss1", teacher_id: TEACHER, lesson_id: "l1", class_id: "k1", kind: "evidence_only", expires_at: new Date(Date.now() + 3600_000).toISOString(), closed_at: null };

  async function send(fields: Record<string, string | File>) {
    const { default: handler } = await import("../pupil-upload.js");
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    const req = new Request("https://x/api/pupil-upload", { method: "POST", body: form });
    const body = Buffer.from(await req.arrayBuffer());
    const res = fakeRes();
    await handler({ method: "POST", url: "/api/pupil-upload", headers: { host: "x", "content-type": req.headers.get("content-type")! }, body } as never, res as never);
    return { status: res.statusCode, body: JSON.parse(res.body) };
  }

  async function photo() {
    const { default: sharp } = await import("sharp");
    // A photo with EXIF (camera make and a GPS position) that must not survive.
    const jpeg = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: { r: 200, g: 180, b: 120 } } })
      .jpeg()
      .withExif({ IFD0: { Make: "Fotak" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "50/1 5/1 0/1" } })
      .toBuffer();
    return new File([new Uint8Array(jpeg)], "fotka.jpg", { type: "image/jpeg" });
  }

  beforeEach(() => {
    tables = { self_assessment_sessions: [SESSION], lessons: [LESSON], class_students: CLASS, pending_items: [] };
  });

  it("stores a cleaned, smaller photo in the teacher's folder and queues it", async () => {
    const { status, body } = await send({ token: TOKEN, studentId: "s1", file: await photo() });
    expect(status).toBe(200);
    expect(body).toEqual({ ok: true, left: 2 });
    const { default: sharp } = await import("sharp");
    const stored = uploaded![0];
    expect(stored.path).toMatch(new RegExp(`^${TEACHER}/zaci/.+\\.jpg$`));
    const meta = await sharp(stored.data).metadata();
    expect(meta.exif).toBeUndefined();
    expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(1800);
    expect(inserted.pending_items[0]).toMatchObject({ kind: "foto", source: "pupil_upload", student_id: "s1", lesson_id: "l1", payload: { session_id: "ss1" } });
  });

  it("refuses a pupil from elsewhere, a non-image and a fourth photo", async () => {
    expect((await send({ token: TOKEN, studentId: "x", file: await photo() })).status).toBe(400);
    expect((await send({ token: TOKEN, studentId: "s1", file: new File(["ahoj"], "a.txt", { type: "text/plain" }) })).status).toBe(400);
    tables.pending_items = [{}, {}, {}];
    const full = await send({ token: TOKEN, studentId: "s1", file: await photo() });
    expect(full.status).toBe(400);
    expect(full.body.error).toMatch(/nejvýš 3/);
    expect(uploaded).toBeUndefined();
  });

  it("tells a propustka QR from a photos-only QR", async () => {
    const loaded = await call("self-assessment", { action: "load", token: TOKEN });
    expect(loaded.body.kind).toBe("evidence_only");
    const submit = await call("self-assessment", { action: "submit", token: TOKEN, studentId: "s1", levels: { c1: "T" } });
    expect(submit.status).toBe(400);
  });
});

describe("check-needs", () => {
  it("refuses a plain diagnosis without asking a model", async () => {
    const { status, body } = await call("check-needs", { text: "Má dyslexii, potřebuje víc času." });
    expect(status).toBe(200);
    expect(body.ok).toBe(false);
    expect(body.problem).toContain("dyslexii");
    expect(sent).toHaveLength(0);
  });

  it("asks a small model about the rest and passes its guidance on", async () => {
    answers.kontrola_potreb = { ok: false, problem: "Text hodnotí osobnost žáka.", guidance: "Napište, co mu pomáhá.", suggestion: "Potřebuje kratší zadání." };
    const { body } = await call("check-needs", { text: "Je líný, potřebuje kratší zadání." });
    expect(body).toEqual(answers.kontrola_potreb);
    expect(sent[0].schema).toBe("kontrola_potreb");
  });

  it("falls back to the usual model when the small one fails", async () => {
    answers.kontrola_potreb = { ok: true, problem: "", guidance: "", suggestion: "" };
    const real = globalThis.fetch;
    let calls = 0;
    vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
      calls += 1;
      if (JSON.parse(init.body).model === "gpt-4.1-nano") return new Response(JSON.stringify({ error: { message: "model not allowed" } }), { status: 403 });
      return real(url, init as never);
    });
    const { status, body } = await call("check-needs", { text: "Při sčítání potřebuje více času." });
    expect(status).toBe(200);
    expect(body.ok).toBe(true);
    expect(calls).toBe(2);
  });

  it("lets concrete needs through", async () => {
    answers.kontrola_potreb = { ok: true, problem: "", guidance: "", suggestion: "" };
    const { body } = await call("check-needs", { text: "Při sčítání potřebuje více času." });
    expect(body.ok).toBe(true);
  });
});
