// @vitest-environment node
/**
 * TinyBuddy on the server: the model only ever sees nicknames, reading tools
 * answer from the teacher's data, proposals save nothing, and the answer
 * streams back as events.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const TEACHER = "t1";
let tables: Record<string, unknown[]> = {};
let inserted: Record<string, unknown[]> = {};
let updated: Record<string, unknown[]> = {};
let rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: TEACHER } }, error: null }) },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      rpcCalls.push({ fn, args });
      return { data: tables[`rpc:${fn}`] ?? [], error: null };
    },
    from: (table: string) => {
      const rows = () => tables[table] ?? [];
      const builder: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in", "not", "order", "limit", "is"]) builder[m] = () => builder;
      builder.single = async () => ({ data: rows()[0] ?? null, error: null });
      builder.maybeSingle = async () => ({ data: rows()[0] ?? null, error: null });
      builder.then = (resolve: (v: unknown) => void) => resolve({ data: rows(), error: null });
      builder.insert = (value: unknown) => {
        (inserted[table] ??= []).push(...(Array.isArray(value) ? value : [value]));
        builder.single = async () => ({ data: { id: `${table}-new` }, error: null });
        return builder;
      };
      builder.update = (value: unknown) => {
        (updated[table] ??= []).push(value);
        return builder;
      };
      return builder;
    },
  }),
}));

const PEOPLE = [
  { id: "s1", first_name: "Adam", last_name: "Bílý", nickname: "Modrá vydra" },
  { id: "s2", first_name: "Eva", last_name: "Malá", nickname: "Šedá sova" },
];

/** Each model round: text deltas and/or tool calls, streamed like OpenAI does. */
/** Answers of structured calls by schema name, for the assistants' tools. */
let structured: Record<string, unknown> = {};
let rounds: { text?: string; tools?: { name: string; args: unknown }[] }[] = [];
let requests: { messages: { role: string; content: unknown }[] }[] = [];

function sse(round: (typeof rounds)[number]): string {
  const chunks: unknown[] = [];
  if (round.text) for (const part of round.text.match(/.{1,7}/gs) ?? []) chunks.push({ choices: [{ delta: { content: part } }] });
  (round.tools ?? []).forEach((t, index) => {
    const args = JSON.stringify(t.args);
    chunks.push({ choices: [{ delta: { tool_calls: [{ index, id: `call${index}`, function: { name: t.name, arguments: args.slice(0, 5) } }] } }] });
    chunks.push({ choices: [{ delta: { tool_calls: [{ index, function: { arguments: args.slice(5) } }] } }] });
  });
  return chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("") + "data: [DONE]\n\n";
}

beforeEach(() => {
  process.env.OPENAI_API_KEY = "test";
  process.env.SUPABASE_URL = "https://db.test";
  process.env.SUPABASE_ANON_KEY = "anon";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
  tables = { students: PEOPLE };
  inserted = {};
  updated = {};
  rpcCalls = [];
  requests = [];
  structured = {};
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    const body = JSON.parse(init.body);
    requests.push(body);
    if (body.stream) return new Response(sse(rounds.shift() ?? { text: "" }));
    // A structured call from a proposal (goal / criteria prompts).
    const schema = body.response_format.json_schema.name;
    const answer = structured[schema] ?? (
      schema === "vyukove_cile"
        ? { goals: [{ teacher: "Žák popíše části rostliny.", pupil: "Dnes se učím popsat rostlinu.", competences: [] }] }
        : { criteria: [{ teacher: "Pojmenuje kořen.", pupil: "Ukážu kořen.", scale: { J: "j", C: "č", T: "t", U: "ú" }, svp_variants: [] }] });
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer) } }] }));
  });
});

afterEach(() => vi.unstubAllGlobals());

function fakeRes() {
  const res = {
    statusCode: 0,
    body: "",
    headers: {} as Record<string, string>,
    setHeader: (k: string, v: string) => {
      res.headers[k.toLowerCase()] = v;
      return res;
    },
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    write(chunk: Buffer) {
      res.body += chunk.toString();
      return true;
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

async function chat(body: unknown) {
  const { default: handler } = await import("../buddy-chat.js");
  const res = fakeRes();
  await handler({ method: "POST", url: "/api/buddy-chat", headers: { host: "x", authorization: "Bearer t" }, body } as never, res as never);
  const events = res.body
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
  return { res, events };
}

describe("buddy-chat", () => {
  it("streams the answer, runs tools and never shows the model a name", async () => {
    tables["rpc:search_everything"] = [
      { kind: "student", id: "s1", title: "Adam Bílý", subtitle: "Modrá vydra", link_id: null },
      { kind: "lesson", id: "l1", title: "Zlomky 2", subtitle: "7.B · říjen", link_id: null },
    ];
    rounds = [{ tools: [{ name: "search", args: { query: "zlomky" } }] }, { text: "Našel jsem lekci Zlomky 2 a Modrá vydra ji má." }];

    const { res, events } = await chat({ message: "Najdi zlomky pro Adama Bílého", context: null });

    expect(res.headers["content-type"]).toContain("application/x-ndjson");
    expect(events[0]).toEqual({ type: "conversation", version: "", id: "buddy_conversations-new" });
    expect(events.find((e) => e.type === "results").items).toHaveLength(2);
    expect(events.filter((e) => e.type === "text").map((e) => e.delta).join("")).toBe("Našel jsem lekci Zlomky 2 a Modrá vydra ji má.");
    expect(events[events.length - 1].type).toBe("done");
    expect(rpcCalls[0]).toEqual({ fn: "search_everything", args: { q: "zlomky", p_teacher: TEACHER, per_kind: 5 } });

    const seen = JSON.stringify(requests.map((r) => r.messages));
    expect(seen).not.toMatch(/Adam|Bílý|Bílého/);
    expect(seen).toContain("Modrá vydra");
    // The conversation is stored pseudonymised, with the hits for the links.
    expect(JSON.stringify((inserted.buddy_messages as { content: string }[]).map((m) => m.content))).not.toMatch(/Adam/);
    const answer = inserted.buddy_messages.find((m) => (m as { role: string }).role === "assistant") as { data: { results: unknown[] } };
    expect(answer.data.results).toHaveLength(2);
  });

  it("proposes a lesson change through the methodology prompts and saves nothing", async () => {
    tables.lessons = [
      {
        id: "l1",
        title: "Rostliny",
        description: "",
        month: "září",
        hours: 1,
        planned_activities: "",
        rvp_outcome: "",
        courses: { name: "Prvouka 2.A", classes: { name: "2.A" }, subjects: { name: "Prvouka" } },
        lesson_goals: [
          {
            educational_goals: {
              id: "g1",
              title: "Starý cíl",
              pupil_text: "",
              evaluation_criteria: [{ id: "c1", teacher_text: "Staré kritérium", pupil_text: "", scale: null, position: 1, sort_order: 0 }],
            },
          },
        ],
      },
    ];
    rounds = [
      {
        tools: [
          {
            name: "propose_lesson_update",
            args: {
              lesson_id: "l1",
              summary: "Jednodušší kritéria",
              title: null,
              description: null,
              month: "říjen",
              hours: null,
              planned_activities: null,
              goal_instruction: null,
              criteria_instruction: "jednodušeji pro žáky",
            },
          },
        ],
      },
      { text: "Návrh je připravený." },
    ];

    tables.buddy_conversations = [{ id: "conv1", context: {} }];
    const { events } = await chat({ message: "Přepiš kritéria jednodušeji", conversationId: "conv1" });

    const proposal = events.find((e) => e.type === "proposal").proposal;
    expect(proposal.type).toBe("lesson_update");
    expect(proposal.before.month).toBe("září");
    expect(proposal.after.month).toBe("říjen");
    // Criteria come from prompts 02–03 and keep the old criterion's id.
    expect(proposal.after.criteria).toEqual([{ id: "c1", teacher: "Pojmenuje kořen.", pupil: "Ukážu kořen.", scale: { J: "j", C: "č", T: "t", U: "ú" } }]);
    expect(requests.some((r) => (r as unknown as { response_format?: { json_schema: { name: string } } }).response_format?.json_schema.name === "kriteria_hodnoceni")).toBe(true);
    // Nothing but the conversation was written.
    expect(Object.keys(inserted)).toEqual(["buddy_messages"]);
    expect(Object.keys(updated)).toEqual(["buddy_conversations"]);
  });

  it("offers the lesson generator prefilled instead of writing lessons in the chat", async () => {
    tables.subjects = [{ id: "sub1", name: "Matematika" }];
    tables.classes = [{ id: "k1", name: "1.A" }];
    rounds = [
      {
        tools: [
          {
            name: "start_lesson_plan",
            args: { summary: "10 lekcí matematiky na září a říjen", subject_name: "matematika", class_id: "k1", count: 10, source_text: "září | 1 | Čísla 1–3" },
          },
        ],
      },
      { text: "Otevřete generátor." },
    ];
    tables.buddy_conversations = [{ id: "conv1", context: {} }];
    const { events } = await chat({ message: "Naplánuj mi 10 lekcí matematiky pro 1.A", conversationId: "conv1" });
    const proposal = events.find((e) => e.type === "proposal").proposal;
    expect(proposal).toMatchObject({
      type: "lesson_plan",
      subject_id: "sub1",
      subject_name: "Matematika",
      class_id: "k1",
      class_name: "1.A",
      count: 10,
      text: "září | 1 | Čísla 1–3",
    });
    expect(Object.keys(inserted)).toEqual(["buddy_messages"]);
  });

  it("narrows the tools and adds the instructions of a skill picked with @", async () => {
    rounds = [{ text: "Výstupy pro Informatiku 7. ročníku najdu v RVP." }];
    await chat({ message: "@rvp Jaké výstupy má informatika v 7. ročníku?", context: null });
    const req = requests[0] as unknown as { tools: { function: { name: string } }[]; messages: { content: string }[] };
    const names = req.tools.map((t) => t.function.name);
    expect(names).toContain("get_rvp");
    expect(names).not.toContain("asistent_lekce");
    expect(req.messages[0].content).toContain("Poradit se s RVP");
    // The title is the question without the mention.
    expect((inserted.buddy_conversations[0] as { title: string }).title).toBe("Jaké výstupy má informatika v 7. ročníku?");
  });

  it("drafts a thematic plan with assistant 07 from RVP outcomes word for word and opens it in the generator", async () => {
    const { searchRvp } = await import("./mapa.js");
    const real = (await searchRvp({ subject: "Informatika", stage: "2", limit: 80 })).outcomes[0];
    structured.tematicky_plan = {
      summary: "Září a říjen: data a informace.",
      rows: [
        { month: "září", week: "1.–2.", topic: "Co jsou data", svp_end: `${real.code} – ${real.text}`, textbook: "", hours: 2 },
        { month: "prosinec", week: "1.", topic: "Mimo období", svp_end: "opakování", textbook: "", hours: 1 },
      ],
      covered: [
        { code: real.code, text: "přeformulováno" },
        { code: "VYMYSLENO-1", text: "nic" },
      ],
      uncovered: ["VYMYSLENO-2"],
      warnings: ["Rozsah učiva určuje ŠVP."],
    };
    rounds = [
      {
        tools: [
          {
            name: "asistent_tematicky_plan",
            args: { predmet: "Informatika", rocnik: "7. ročník", trida_id: null, od: "září", do: "říjen", hodin_tydne: 1, tematicka_oblast: null, ucebnice: null, poznamky: null },
          },
        ],
      },
      { text: "Plán pro září a říjen je v tabulce." },
    ];
    const { events } = await chat({ message: "@tematicky-plan Informatika 7. ročník, září a říjen, 1 h týdně", context: null });
    const plan = events.find((e) => e.type === "proposal")?.proposal;
    expect(plan.type).toBe("thematic_plan");
    expect(plan.months).toEqual(["září", "říjen"]);
    // Only rows in the chosen months, and only outcomes from RVP, in its wording.
    expect(plan.plan.rows.map((r: { topic: string }) => r.topic)).toEqual(["Co jsou data"]);
    expect(plan.plan.covered).toEqual([{ code: real.code, text: real.text }]);
    expect(plan.plan.uncovered).toEqual([]);
    const call = requests.find((r) => (r as unknown as { response_format?: { json_schema: { name: string } } }).response_format?.json_schema.name === "tematicky_plan") as unknown as {
      messages: { content: string }[];
    };
    expect(call.messages[1].content).toContain(real.code);
    expect(call.messages[1].content).toContain("Hodin týdně: 1");
    expect(call.messages[0].content).toContain("zhruba 8 hodin");
    const system = (requests[0] as unknown as { messages: { content: string }[] }).messages[0].content;
    expect(system).toContain("Navrhnout tematický plán");
  });

  it("gives the Didaktický rádce the catalogue tools and the authors' guidance", async () => {
    rounds = [{ tools: [{ name: "najdi_metody", args: { faze: "R", forma: null, rocnik: 4, dotaz: null } }] }, { text: "Zkuste Pětilístek." }];
    const { events } = await chat({ message: "@didaktik Jakou reflexi pro 4. třídu?", context: null });
    const req = requests[0] as unknown as { tools: { function: { name: string } }[]; messages: { content: string }[] };
    expect(req.tools.map((t) => t.function.name)).toEqual(expect.arrayContaining(["najdi_metody", "metoda", "prirucka"]));
    expect(req.messages[0].content).toContain("Jak má AI asistent katalog používat");
    expect(req.messages[0].content).toContain("Nové taxonomie");
    const toolReply = JSON.stringify(requests[1].messages);
    expect(toolReply).toContain("Pětilístek");
    expect(events[events.length - 1].type).toBe("done");
  });

  it("gives @individualizace the assistant's instructions and the pupil's needs, never a diagnosis", async () => {
    tables.students = [{ ...PEOPLE[0], task_approach: "nizka_sebeduvera", needs_text: "Při diktátu potřebuje víc času." }];
    rounds = [{ text: "Navrhuji kratší zadání po krocích." }];
    await chat({ message: "@individualizace Jak upravit diktát pro Adama Bílého?", context: null });
    const system = (requests[0] as unknown as { messages: { content: string }[] }).messages[0].content;
    // The prototype's instructions word for word and the legal frame; a group only when the teacher names one.
    expect(system).toContain("Doporučení školského poradenského zařízení (ŠPZ — PPP/SPC)");
    expect(system).toContain("# LEGISLATIVNÍ RÁMEC");
    expect(system).toContain("potřebuje větší podporu; slovy učitele: Při diktátu potřebuje víc času.");
    expect(system).toContain("na diagnózu se nikdy neptej");
    expect(JSON.stringify(requests.map((r) => r.messages))).not.toMatch(/Adam|Bílý/);
    const names = (requests[0] as unknown as { tools: { function: { name: string } }[] }).tools.map((t) => t.function.name);
    expect(names).toEqual(expect.arrayContaining(["potreby_zaka", "katalog_skupiny"]));
  });

  it("loads another group's catalogue when the teacher names it", async () => {
    rounds = [{ tools: [{ name: "katalog_skupiny", args: { skupina: "zp" } }] }, { text: "Zvětšené písmo." }];
    await chat({ message: "@individualizace Žák se zrakovým postižením, co s pracovním listem?", context: null });
    expect(JSON.stringify(requests[1].messages)).toContain("Zrakové postižení");
  });

  it("knows what the app can do, never asks to confirm what was said, and plans from a total of lessons", async () => {
    const { buddySystemPrompt } = await import("./buddy.js");
    const system = buddySystemPrompt(null, new Date("2026-12-09"));
    expect(system).toContain("Ty třídu, žáka, předmět ani tematický plán nezaložíš");
    expect(system).toContain("Nikdy ho nežádej, aby to potvrdil");
    expect(system).toContain("2. pololetí únor až červen");
    const { thematicPlanPrompt } = await import("./prompts.js");
    const { system: planSystem, user } = thematicPlanPrompt({ subject: "Informatika", grade: "7. ročník", months: ["únor", "březen", "duben", "květen", "červen"], hoursPerWeek: 1, totalHours: 10, outcomes: [] });
    expect(planSystem).toContain("celkem 10 hodin");
    expect(user).toContain("Hodin celkem: 10");
  });

  it("calls itself the Formative module of Tiny, names assistants by task and gives crisis contacts", async () => {
    const { buddySystemPrompt, crisisNote } = await import("./buddy.js");
    const system = buddySystemPrompt(null, new Date("2026-12-09"));
    expect(system).toContain("Formativní modul aplikace Tiny");
    expect(system).toContain("Linka první psychické pomoci 116 123");
    expect(system).not.toMatch(/asistent 0\d/);
    expect(crisisNote("Chci se zabít")).toContain("116 123");
    expect(crisisNote("Žák mi řekl, že nechce žít")).toContain("Linka bezpečí 116 111");
    expect(crisisNote("Navrhni lekci o zlomcích")).toBeNull();
    rounds = [{ text: "Je mi líto, že se tak cítíte." }];
    await chat({ message: "Chci se zabít", context: null });
    expect((requests[0] as unknown as { messages: { content: string }[] }).messages[0].content).toContain("Teď neřeš výuku");
  });

  it("asks for a message", async () => {
    const { res } = await chat({ message: "  " });
    expect(res.statusCode).toBe(400);
  });
});

describe("methodology", () => {
  it("finds passages with their source", async () => {
    const { methodologyPassages } = await import("./buddy.js");
    const found = methodologyPassages("jak formulovat kritéria hodnocení");
    expect(found.length).toBeGreaterThan(0);
    expect(found[0].source).toBeTruthy();
    expect(methodologyPassages("")).toEqual([]);
  });
});

describe("RVP for Tiny", () => {
  it("lists all outcomes of a named thematic area, in order, and nothing from other areas", async () => {
    const { searchRvp } = await import("./mapa.js");
    const found = await searchRvp({ subject: "informatika", stage: "2", query: "OVU pro 7. ročník v oblasti informační systémy" });
    expect(found.subject).toEqual({ code: "INF", name: "Informatika" });
    expect(found.strand).toBe("Informační systémy");
    expect(found.outcomes.map((o) => o.code)).toEqual(["INF-INF-003-ZV9-009", "INF-INF-003-ZV9-010", "INF-INF-003-ZV9-011"]);
    expect(found.outcomes[1].text).toBe("Pro řešení problému vytvoří tabulku evidence dat a stanoví pravidla pro práci se záznamy.");
  });

  it("reads the stage from a grade and gives an outcome with its levels by code", async () => {
    const { rvpStageOf, rvpOutcomeDetail } = await import("./mapa.js");
    expect(rvpStageOf("7. ročník")).toBe("2");
    expect(rvpStageOf("3.A")).toBe("1");
    expect(rvpStageOf("3. ročník ZŠ")).toBe("1");
    expect(rvpStageOf("prima víceletého gymnázia (odpovídá 6. ročníku ZŠ)")).toBe("2");
    expect(rvpStageOf("kvinta víceletého gymnázia (odpovídá 1. ročníku SŠ)")).toBeNull();
    expect(rvpStageOf("2. ročník SŠ")).toBeNull();
    expect(rvpStageOf("druhý stupeň")).toBe("2");
    expect(rvpStageOf("informatika")).toBeNull();
    const d = await rvpOutcomeDetail("inf-inf-003-zv9-009");
    expect(d?.strand).toBe("Informační systémy");
    expect(d?.levels[0]).toMatchObject({ name: "Minimální doporučená úroveň" });
  });

  it("knows subjects by the names teachers use and lists them whole without words", async () => {
    const { searchRvp } = await import("./mapa.js");
    const prvouka = await searchRvp({ subject: "Prvouka", stage: "1" });
    expect(prvouka.subject?.code).toBe("CJS");
    expect(prvouka.outcomes.length).toBeGreaterThan(5);
    expect(prvouka.outcomes.every((o) => o.stage !== "ZV9")).toBe(true);
    expect((await searchRvp({ subject: "Astrologie" })).subject).toBeNull();
  });

  it("gives Tiny the tool and the rule to quote RVP only from it", async () => {
    const { BUDDY_TOOLS, buddySystemPrompt, runTool } = await import("./buddy.js");
    expect(BUDDY_TOOLS.map((t) => t.function.name)).toContain("get_rvp");
    const prompt = buddySystemPrompt(null, new Date("2026-12-07"));
    expect(prompt).toContain("jen z nástroje get_rvp");
    expect(prompt).toContain("nikdy ji nevydávej za text RVP");
    const result = (await runTool(
      "get_rvp",
      JSON.stringify({ subject: "Informatika", stage: null, grade: "7. ročník", query: "informační systémy", code: null }),
      {} as never,
    )) as { zdroj: string; tematicka_oblast: string; vsechny_vysledky_oblasti: boolean; vysledky: { kod: string; konec: string }[] };
    expect(result.zdroj).toBe("RVP ZV 2025");
    expect(result.tematicka_oblast).toBe("Informační systémy");
    expect(result.vsechny_vysledky_oblasti).toBe(true);
    expect(result.vysledky.map((v) => v.kod)).toEqual(["INF-INF-003-ZV9-009", "INF-INF-003-ZV9-010", "INF-INF-003-ZV9-011"]);
    expect(result.vysledky[0].konec).toBe("9. ročníku");
  });
});

describe("formative loop in the chat", () => {
  const LESSON = {
    id: "l1",
    title: "Části rostliny",
    rvp_outcome: "",
    courses: { id: "c1", name: "Prvouka 3.A", classes: { name: "3.A" }, subjects: { name: "Prvouka" } },
    lesson_goals: [
      {
        educational_goals: {
          id: "g1",
          title: "Žák pojmenuje části rostliny.",
          pupil_text: "Učím se pojmenovat části rostliny.",
          evaluation_criteria: [
            { id: "c2", teacher_text: "Ukáže květ.", pupil_text: "Ukážu květ.", description: "", scale: null, level_scale: "jctu", position: 2, sort_order: 1 },
            { id: "c1", teacher_text: "Pojmenuje kořen.", pupil_text: "Pojmenuji kořen.", description: "", scale: null, level_scale: "jctu", position: 1, sort_order: 0 },
          ],
        },
      },
    ],
  };
  const ctx = (proposals: unknown[] = []) => ({
    db: (globalThis as { __db?: unknown }).__db,
    teacherId: TEACHER,
    people: PEOPLE,
    today: new Date("2026-12-07"),
    onResults: () => {},
    onProposal: (p: unknown) => proposals.push(p),
  });
  async function run(name: string, args: unknown, proposals: unknown[] = []) {
    const { createClient } = await import("@supabase/supabase-js");
    (globalThis as { __db?: unknown }).__db = createClient("x", "y");
    const { runTool } = await import("./buddy.js");
    return (await runTool(name, JSON.stringify(args), ctx(proposals) as never)) as Record<string, unknown>;
  }

  it("lists the assistants as tools and tells Tiny to use them instead of answering itself", async () => {
    const { BUDDY_TOOLS, buddySystemPrompt } = await import("./buddy.js");
    const names = BUDDY_TOOLS.map((t) => t.function.name);
    for (const n of ["asistent_cil", "asistent_kriteria", "asistent_prubeh_hodiny", "asistent_zpetna_vazba", "asistent_radce"]) expect(names).toContain(n);
    const prompt = buddySystemPrompt(null, new Date("2026-12-07"));
    expect(prompt).toContain("nikdy neodpovídej sám, vždy zavolej asistenta");
    expect(prompt).toContain("doslova z výsledku asistenta");
  });

  it("writes a set of six goals, one per level of the New Taxonomy", async () => {
    const result = await run("asistent_cil", {
      rezim: "sada", lesson_id: null, predmet: "Prvouka", rocnik: "3. ročník", tema: "Rostliny",
      vystup_rvp: null, kompetence: null, cinnost: null, uroven: null, cil_ucitele: null,
    });
    expect((result.cile as unknown[]).length).toBe(6);
    const levels = requests.map((r) => (r.messages[1].content as string).match(/[Úú]roveň[^0-9]{0,40}([1-6])/)?.[1]).filter(Boolean);
    expect(new Set(levels).size).toBe(6);
  });

  it("gives criteria with the pupils' sentences in the order of the scale, from the lesson", async () => {
    tables.lessons = [LESSON];
    structured.kriteria_hodnoceni = {
      analysis: { level: 1, process: "vybaveni", dimension: "deklarativni-znalosti" },
      warnings: [],
      criteria: [{ teacher: "Pojmenuje kořen.", pupil: "Pojmenuji kořen.", scale: { J: "1", C: "2", T: "3", U: "4" }, behaviour: false, svp_variants: [] }],
    };
    const result = await run("asistent_kriteria", { lesson_id: "l1", cil: null, predmet: null, rocnik: null, poznamky: null, potreby: [] });
    expect(result.skala).toBe("JČTÚ");
    expect((result.kriteria as { skala_pro_zaky: string[] }[])[0].skala_pro_zaky).toEqual(["1", "2", "3", "4"]);
    expect(requests[0].messages[1].content).toContain("Žák pojmenuje části rostliny.");
  });

  it("plans the course of a lesson and offers it for saving into the lesson", async () => {
    tables.lessons = [LESSON];
    structured.prubeh_hodiny = {
      model: "eur", why: "rámec", phases: [{ name: "Evokace", minutes: 45, method: "V-CH-D", teacher: "", pupils: "", level: 1, evidence: [{ criterion: 1, technique: "pozorování" }] }],
      materials: [], watch_out: [], exit_ticket: "propustka", merrill_check: [],
    };
    const proposals: { type: string; flow: { minutes: number } }[] = [];
    const result = await run("asistent_prubeh_hodiny", { lesson_id: "l1", cil: null, kriteria: [], predmet: null, rocnik: null, minuty: 45, poznamky: null }, proposals);
    expect(result.model).toBe("eur");
    expect(proposals[0]).toMatchObject({ type: "lesson_flow", lesson_id: "l1", flow: { minutes: 45 } });
    // Criteria go in the lesson's order.
    expect(requests[0].messages[1].content).toMatch(/Pojmenuje kořen[\s\S]*Ukáže květ/);
  });

  it("saves the assistants' goal and criteria word for word, without asking the model again", async () => {
    tables.lessons = [LESSON];
    tables.profiles = [{ pedagogical_model: "vysvedceni_jinak" }];
    const proposals: { type: string; after: { goal: unknown; criteria: { id: string | null; scale: Record<string, string> }[] } }[] = [];
    await run(
      "propose_lesson_update",
      {
        lesson_id: "l1", summary: "Nový cíl a kritéria", title: null, description: null, month: null, hours: null, planned_activities: null,
        goal_instruction: null, criteria_instruction: null,
        goal_teacher: "Žák porovná dvě rostliny.", goal_pupil: "Učím se porovnat dvě rostliny.",
        criteria: [{ pro_ucitele: "Najde dva rozdíly.", pro_zaky: "Najdu dva rozdíly.", skala_pro_zaky: ["a", "b", "c", "d"] }],
      },
      proposals,
    );
    expect(requests).toHaveLength(0);
    expect(proposals[0].after.goal).toEqual({ teacher: "Žák porovná dvě rostliny.", pupil: "Učím se porovnat dvě rostliny." });
    expect(proposals[0].after.criteria).toEqual([{ id: "c1", teacher: "Najde dva rozdíly.", pupil: "Najdu dva rozdíly.", scale: { J: "a", C: "b", T: "c", U: "d" } }]);
  });

  it("offers lesson ideas first, without a goal or RVP", async () => {
    structured.napady_lekce = {
      ideas: [
        { title: "Navigátor a dispečer", hook: "Jeden má mapu, druhý jízdní řád.", pupils_do: "Dvojice plánují cestu jen mluvením.", why: "Musí se domluvit." },
        { title: "Krizová karta", hook: "Plán pokazí zpoždění.", pupils_do: "Skupiny hledají náhradní spoj.", why: "Řeší problém." },
      ],
    };
    const result = await run("asistent_napady_lekce", {
      zadani: "Informatika 7. třída, mapy a jízdní řády autobusů, ať to je hravé",
      predmet: "Informatika", rocnik: "7. ročník", minuty: 45, uz_navrzene: ["Závod k zastávce"],
    });
    const schemas = requests.map((r) => (r as unknown as { response_format: { json_schema: { name: string } } }).response_format.json_schema.name);
    expect(schemas).toEqual(["napady_lekce"]);
    expect(requests[0].messages[1].content).toContain("Závod k zastávce");
    expect(result.napady).toHaveLength(2);
    expect(result.napady[0]).toMatchObject({ nazev: "Navigátor a dispečer" });
    expect(result.jak_odpovedet).toContain("Neptej se na cíle");
  });

  it("works a picked idea out into a table and E-U-R activities and leaves RVP, goal and criteria for saving", async () => {
    tables.profiles = [{ pedagogical_model: "vysvedceni_jinak" }];
    structured.navrh_lekce = {
      title: "Dostaň se tam včas", topic: "jízdní řády", overview: "Dvojice plánují cestu autobusem.", develops: "komunikaci", social_form: "dvojice",
      materials: ["projektor"], preparation: ["Vyberte cíl cesty."],
      phases: [
        { eur: "reflexe", name: "Sdílení a reflexe", minutes: 10, teacher: "Vede rozhovor.", pupils: "Porovnávají plány.", description: "", steps: [], prompts: ["Co vám pomohlo?"] },
        { eur: "evokace", name: "Úvod", minutes: 5, teacher: "Představí situaci.", pupils: "Odhadují.", description: "Sraz u ZOO.", steps: [], prompts: [] },
        { eur: "uvedomeni", name: "Navigátor a dispečer", minutes: 30, teacher: "Rozdá role.", pupils: "Plánují.", description: "Zády k sobě.", steps: ["Plánování (7 min)."], prompts: [" "] },
      ],
      faster: [], support: [], tips: ["Start je vždy škola."],
    };
    const proposals: Record<string, unknown>[] = [];
    const result = await run(
      "asistent_lekce",
      { napad: "Navigátor a dispečer: jeden má mapu, druhý jízdní řád.", zadani: "mapy a jízdní řády", upravy: null, plan_id: null, predmet: "Informatika", rocnik: "7. ročník", minuty: 45 },
      proposals as never,
    );
    const schemas = requests.map((r) => (r as unknown as { response_format: { json_schema: { name: string } } }).response_format.json_schema.name);
    // Only the lesson: no goal, no criteria until the teacher saves it.
    expect(schemas).toEqual(["navrh_lekce"]);
    const proposal = proposals[0] as { type: string; lesson: Record<string, unknown>; design: { phases: { eur: string; prompts: string[] }[] } };
    expect(proposal).toMatchObject({ type: "lesson_draft", plan_id: null, lesson: { title: "Dostaň se tam včas", subject_name: "Informatika", minutes: 45, level_scale: "jctu" } });
    expect(proposal.design.phases.map((p) => p.eur)).toEqual(["evokace", "uvedomeni", "reflexe"]);
    expect(proposal.design.phases[1].prompts).toEqual([]);
    expect(proposal).not.toHaveProperty("criteria_request");
    expect(result.jak_odpovedet).toContain("Nepiš tabulku");
    expect(result).not.toHaveProperty("cil");
  });

  it("works out the course of an existing lesson towards its approved goal and saves it into that lesson", async () => {
    tables.profiles = [{ pedagogical_model: "vysvedceni_jinak" }];
    tables.lessons = [{ ...LESSON, course_id: "c1", lesson_goals: [{ educational_goals: { ...LESSON.lesson_goals[0].educational_goals, success_criterion: "Ukáže a pojmenuje tři části." } }] }];
    structured.navrh_lekce = {
      title: "Jiný název", topic: "rostliny", overview: "Žáci skládají rostlinu.", develops: "", social_form: "dvojice",
      materials: [], preparation: [],
      phases: [{ eur: "uvedomeni", name: "Skládačka", minutes: 45, teacher: "Rozdá části.", pupils: "Skládají.", description: "", steps: [], prompts: [] }],
      faster: [], support: [], tips: [],
    };
    const proposals: Record<string, unknown>[] = [];
    const result = await run(
      "asistent_lekce",
      { napad: "Skládačka rostliny", zadani: null, upravy: null, plan_id: null, lesson_id: "l1", predmet: null, rocnik: null, minuty: 45 },
      proposals as never,
    );
    expect(requests[0].messages[1].content).toContain("Žák pojmenuje části rostliny.");
    expect(requests[0].messages[1].content).toContain("Kritérium hodnocení: Ukáže a pojmenuje tři části.");
    expect(proposals[0]).toMatchObject({ type: "lesson_draft", lesson_id: "l1", lesson_title: "Části rostliny", lesson: { title: "Části rostliny", subject_name: "Prvouka" } });
    expect(result.jak_odpovedet).toContain("Uložit do lekce");
  });

  it("tells Tiny that a short yes means doing what it offered, without repeating itself", async () => {
    const { buddySystemPrompt } = await import("./buddy.js");
    const prompt = buddySystemPrompt(null, new Date("2026-12-11"));
    expect(prompt).toContain("„tak jo“");
    expect(prompt).toContain("hned udělej, co jsi nabídl");
  });

  it("tells Tiny to design lessons only through the lesson assistant", async () => {
    const { buddySystemPrompt } = await import("./buddy.js");
    const prompt = buddySystemPrompt(null, new Date("2026-12-07"));
    expect(prompt).toContain("zavolej asistent_lekce");
    expect(prompt).toContain("nikdy nepiš vlastními slovy");
  });

  it("says when a pupil has nothing in the portfolio to write from", async () => {
    tables.students = [{ ...PEOPLE[0], interests: "", communication_preferences: "", learning_styles: "", notes: "" }];
    const result = await run("asistent_zpetna_vazba", { student_id: "s1", obdobi: "1", rezim: "zpetna_vazba", pro_koho: "zak", pokyny: null });
    expect(String(result.poznamka)).toMatch(/žádné důkazy/);
    expect(requests).toHaveLength(0);
  });
});
