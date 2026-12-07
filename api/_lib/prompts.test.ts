import { describe, expect, it } from "vitest";
import {
  CRITERIA_SCHEMA,
  CRITERIA_SCHEMA_EDUVIA,
  EVALUATION_SCHEMA,
  readExitTicketPrompt,
  readExitTicketSchema,
  GOAL_CHECK_SCHEMA,
  GOAL_SCHEMA,
  PLAN_ROWS_SCHEMA,
  planRowsPrompt,
  REVIEW_SCHEMA,
  criteriaPrompt,
  evaluationPrompt,
  cleanTaxonomy,
  goalCheckPrompt,
  goalPrompt,
  gradeFromClassName,
  reviewPrompt,
  type EvaluationInput,
} from "./prompts.js";
import { STYLE_GUIDE } from "./style-guide.js";
import { SAMPLE_CRITERIA_INPUT, SAMPLE_GOAL_INPUT, SAMPLE_GOOD_EVALUATION } from "./methodology-samples.js";

const EVALUATION_INPUT: EvaluationInput = {
  mode: "feedback",
  nickname: "Modrá vydra",
  grade: "3. ročník",
  subject: "Prvouka",
  period: "2026-09-01 – 2026-09-30",
  goal: "Žák popíše části rostliny.",
  profile: "",
  previous: "",
  levels: [{ ref: "U1", line: "Popíšu části rostliny → T (téměř osvojeno), hodnocení učitele, 2026-09-20" }],
  proofs: [{ ref: "D1", line: "Nákres rostliny (camera, 2026-09-18)" }],
  teacherInstructions: "",
  tone: "přátelský",
  length: "4–6 vět",
};

const ALL_PROMPTS = {
  goal: goalPrompt(SAMPLE_GOAL_INPUT),
  criteria: criteriaPrompt(SAMPLE_CRITERIA_INPUT),
  evaluation: evaluationPrompt(EVALUATION_INPUT),
  review: reviewPrompt({ text: SAMPLE_GOOD_EVALUATION, grade: "2. ročník", mode: "certificate" }),
};

describe("every methodology prompt", () => {
  it.each(Object.entries(ALL_PROMPTS))("%s carries the shared language rules", (_, p) => {
    expect(p.system).toContain(STYLE_GUIDE);
  });

  it.each(Object.entries(ALL_PROMPTS))("%s no longer asks the teacher first", (_, p) => {
    // The chat prompts opened by asking questions; in the app they are fields.
    expect(p.system).not.toMatch(/vyzveš|vyzvi|doptej/i);
  });
});

describe("01 · goal", () => {
  it("passes the form fields and the Key, competences and themes", () => {
    const { system, user } = ALL_PROMPTS.goal;
    expect(user).toContain("Předmět: Přírodopis");
    expect(user).toContain("Ročník: 6. ročník");
    expect(user).toContain("Téma (co se žáci učí): Fotosyntéza");
    for (const k of ["Klíč pro tvorbu vzdělávacích cílů podle Nové taxonomie", "Klíčové kompetence", "Průřezová témata"]) {
      expect(system).toContain(`Podklad: ${k}`);
    }
    expect(system).toContain("bez „Učím se“");
    expect(system).toContain("„Opravím chybu v krátkém programu.“");
    expect(system).toContain("Nepoužívej Bloomovu taxonomii");
    // The knowledge comes first, so the shared start of the prompt is cached.
    expect(system.indexOf("# Podklady")).toBe(0);
  });

  it("asks for one level when the teacher picked it", () => {
    expect(goalPrompt({ ...SAMPLE_GOAL_INPUT, level: 5 }).system).toContain("na úrovni 5");
  });

  it("checks a teacher's own goal by the Key", () => {
    const { system, user } = goalCheckPrompt({ goal: "Žák dokáže pochopit, jak funguje internet.", subject: "Informatika", grade: "6. ročník" });
    expect(system).toContain("Pro kontrolu existujících cílů");
    expect(user).toContain("Cíl: Žák dokáže pochopit");
  });

  it("accepts only a process that belongs to the level", () => {
    expect(cleanTaxonomy(3, "porovnavani", "deklarativni-znalosti")).toEqual({ level: 3, process: "porovnavani", dimension: "deklarativni-znalosti" });
    expect(cleanTaxonomy(1, "porovnavani", "x")).toEqual({ level: 1, process: null, dimension: null });
    expect(cleanTaxonomy(9, "integrace", "myslenkove-postupy")).toEqual({ level: null, process: null, dimension: "myslenkove-postupy" });
  });
});

describe("02 + 03 · criteria with JČTÚ", () => {
  it("attaches the SVP classification only when needs are ticked", () => {
    expect(ALL_PROMPTS.criteria.system).not.toContain("Klasifikace SVP");
    const withSvp = criteriaPrompt({ ...SAMPLE_CRITERIA_INPUT, svpNeeds: ["dyslexie"] });
    expect(withSvp.system).toContain("Podklad: Klasifikace SVP (MŠMT)");
    expect(withSvp.user).toContain("Speciální vzdělávací potřeby: dyslexie");
  });

  it("carries the goal's level and process, the scale, the examples and chapters 5.2 and 6.3", () => {
    const { system, user } = ALL_PROMPTS.criteria;
    expect(user).toContain("Úroveň / proces / dimenze cíle: 3 / porovnavani / deklarativni-znalosti");
    expect(system).toContain("J — Ještě neosvojeno");
    expect(system).toContain("Ú — Úplně osvojeno");
    expect(system).toContain("Poznám, kdy ve slově slyším měkkou hlásku");
    expect(system).toContain("přírodní podmínky dvou oblastí Afriky");
    expect(system).toContain("## 6.3 Stupnice hodnocení");
    expect(system).toContain("## 5.2 Stupnice pro hodnocení chování");
    expect(system).toContain("Nikdy nestupňuj, jak velkou motivaci");
  });
});

/** Walk a JSON schema by property names. */
function prop(schema: unknown, ...path: string[]): Record<string, unknown> {
  let node = schema as Record<string, unknown>;
  for (const key of path) {
    const props = (node.properties ?? (node.items as Record<string, unknown>)?.properties) as Record<string, unknown>;
    node = props[key] as Record<string, unknown>;
  }
  return node;
}

describe("02 + 03 · criteria with Eduvia", () => {
  const eduvia = criteriaPrompt({ ...SAMPLE_CRITERIA_INPUT, scale: "eduvia" });

  it("grades on D–Z with the Eduvia documents instead of Vysvědčení JINAK", () => {
    expect(eduvia.system).toContain("## Škála D–C–B−–B+–A–Z (rámec Eduvia)");
    expect(eduvia.system).toContain("Podklad: Metodika tvorby kriteriálních tabulek (Eduvia, dokument 5)");
    expect(eduvia.system).toContain("Podklad: Sebehodnocení žáků (Eduvia, dokument 7)");
    expect(eduvia.system).not.toContain("## 6.3 Stupnice hodnocení");
    expect(eduvia.system).not.toContain("J — Ještě neosvojeno");
    expect(eduvia.system).toContain("A je očekávaný standard");
    expect(eduvia.user).toContain("Škála: D–C–B−–B+–A–Z");
  });

  it("asks for the six Eduvia codes", () => {
    expect(Object.keys(prop(CRITERIA_SCHEMA_EDUVIA.schema, "criteria", "scale").properties)).toEqual(["D", "C", "BM", "BP", "A", "Z"]);
    expect(Object.keys(prop(CRITERIA_SCHEMA.schema, "criteria", "scale").properties)).toEqual(["J", "C", "T", "U"]);
  });

  it("reads an Eduvia paper ticket with its own boxes", () => {
    expect(readExitTicketPrompt(["a"], "eduvia")).toContain('B+ (napiš "BP")');
    expect(prop(readExitTicketSchema("eduvia").schema, "criteria", "level").enum).toEqual(["D", "C", "BM", "BP", "A", "Z", ""]);
  });
});

describe("04 · evaluation", () => {
  it("speaks of the Eduvia scale and knowledge for an Eduvia teacher", () => {
    const { system } = evaluationPrompt({ ...EVALUATION_INPUT, scale: "eduvia" });
    expect(system).toContain("Podklad: Souhrnná slovní zpětná vazba (Eduvia, dokument 8)");
    expect(system).toContain("D–C–B−–B+–A–Z");
    expect(system).not.toContain("Podklad: Hodnocení v teoretických předmětech (Vysvědčení JINAK, kap. 6)");
  });

  it("writes to the parents when the teacher asks", () => {
    expect(ALL_PROMPTS.evaluation.system).toContain("přímo žákovi ve 2. osobě");
    const parents = evaluationPrompt({ ...EVALUATION_INPUT, audience: "rodice" });
    expect(parents.system).toContain("Text je určený rodičům");
    expect(parents.system).toContain("V tomto období Modrá vydra");
  });

  it("names the pupil only by nickname and cites sources", () => {
    const { user } = ALL_PROMPTS.evaluation;
    expect(user).toContain("přezdívkou Modrá vydra");
    expect(user).toContain("[U1] Popíšu části rostliny");
    expect(user).toContain("[D1] Nákres rostliny");
  });

  it("keeps next steps out of a school report and in running feedback", () => {
    expect(ALL_PROMPTS.evaluation.system).toContain("Režim: průběžná zpětná vazba");
    const report = evaluationPrompt({ ...EVALUATION_INPUT, mode: "certificate" });
    expect(report.system).toContain("Režim: text na vysvědčení");
    expect(report.system).toContain("recommendations_outside");
  });

  it("lets the methodology win over the tone setting", () => {
    expect(ALL_PROMPTS.evaluation.system).toContain("zásady mají přednost");
  });

  it("marks missing facts instead of inventing them", () => {
    expect(ALL_PROMPTS.evaluation.system).toContain("[doplnit: …]");
    expect(ALL_PROMPTS.evaluation.system).toContain("to_verify");
  });
});

describe("05 · Rádce", () => {
  it("flags future-oriented text only on a school report", () => {
    expect(ALL_PROMPTS.review.system).toContain("doporuč odstranění");
    const feedback = reviewPrompt({ text: "x", grade: "", mode: "feedback" });
    expect(feedback.system).toContain("Doporučení dalších kroků sem patří");
    expect(feedback.user).toContain("Ročník hodnoceného žáka: neuveden");
  });

  it("never writes the evaluation itself", () => {
    expect(ALL_PROMPTS.review.system).toContain("Nevytvářej nové slovní hodnocení");
  });

  it("watches the nine areas and lists language errors apart", () => {
    const { system } = ALL_PROMPTS.review;
    for (const area of ["#### 1. Popisný × hodnoticí jazyk", "#### 5. Subjektivní domněnky", "#### 9. Jazyková správnost"]) {
      expect(system).toContain(area);
    }
    expect(system).toContain("Do limitu 4 vět se nepočítají");
    expect(system).toContain("Milá A., jsi moc šikovná holčička");
  });
});

describe("output schemas", () => {
  // OpenAI strict mode: every object lists all its properties as required and
  // allows nothing else.
  function assertStrict(node: unknown, path = "$"): void {
    if (!node || typeof node !== "object") return;
    const n = node as Record<string, unknown>;
    if (n.type === "object") {
      expect(n.additionalProperties, path).toBe(false);
      expect([...(n.required as string[])].sort(), path).toEqual(Object.keys(n.properties as object).sort());
    }
    for (const [k, v] of Object.entries(n)) assertStrict(v, `${path}.${k}`);
  }

  it.each([GOAL_SCHEMA, GOAL_CHECK_SCHEMA, CRITERIA_SCHEMA, EVALUATION_SCHEMA, REVIEW_SCHEMA, PLAN_ROWS_SCHEMA])("$name is strict", (s) => {
    assertStrict(s.schema);
  });
});

describe("thematic plan → lessons", () => {
  it("splits by the chosen lesson length and keeps to the plan", () => {
    const p = planRowsPrompt({ subject: "Prvouka", grade: "3. ročník", hoursPerLesson: 2 });
    expect(p).toContain("o 2 vyučovacích hodinách");
    expect(p).toContain("nic si nevymýšlej");
    expect(p).toContain(STYLE_GUIDE);
  });
});

describe("gradeFromClassName", () => {
  it.each([
    ["7.B", "7. ročník"],
    ["3.A", "3. ročník"],
    ["Sexta", "Sexta"],
    ["", ""],
  ])("%s → %s", (input, out) => expect(gradeFromClassName(input)).toBe(out));
});
