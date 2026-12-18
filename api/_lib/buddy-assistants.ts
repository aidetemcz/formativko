import { structuredCompletion, type ToolDefinition } from "./llm.js";
import {
  CRITERIA_SCHEMA,
  EVALUATION_SCHEMA,
  GOAL_CHECK_SCHEMA,
  GOAL_SCHEMA,
  LESSON_FLOW_SCHEMA,
  THEMATIC_PLAN_SCHEMA,
  cleanTaxonomy,
  cleanThematicPlan,
  MONTH_WEEKS,
  planHoursBudget,
  thematicPlanPrompt,
  type ThematicPlanOutput,
  criteriaPrompt,
  criteriaSchema,
  evaluationPrompt,
  goalCheckPrompt,
  goalPrompt,
  gradeFromClassName,
  lessonFlowPrompt,
  LESSON_DESIGN_SCHEMA,
  LESSON_IDEAS_SCHEMA,
  cleanLessonDesign,
  lessonDesignPrompt,
  lessonIdeasPrompt,
  type LessonDesignOutput,
  type LessonIdeasOutput,
  type CriteriaOutput,
  type EvaluationOutput,
  type GoalCheckOutput,
  type GoalOutput,
  type LessonFlowOutput,
} from "./prompts.js";
import { runReview } from "./review.js";
import { buildEvaluationInput } from "./evaluation-input.js";
import { SCHOOL_MONTHS, schoolPeriods } from "../../src/constants/schoolYear.js";
import { rvpStageOf, searchRvp } from "./mapa.js";
import { levelCodes, type ScaleCode } from "../../src/constants/scales.js";
import { isRvpOutcome } from "../../src/lib/outcomes.js";

/**
 * The formative loop as TinyBuddy's tools (metodika „Využití chatbotů pro
 * podporu formativního přístupu“, phases 1–4, and prompt 06): each tool runs
 * the same assistant the rest of the app uses — 01 goal, 02 + 03 criteria
 * with the scale, 06 course of the lesson, 04 feedback from the pupil's
 * portfolio, 05 the Rádce — with strict JSON, so Buddy relays a result
 * instead of improvising one. Nothing here saves; the course of a lesson
 * comes back as a proposal the teacher saves with a click.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

/** What the assistants need from Buddy's tool runner. */
export interface AssistantHelpers {
  loadLesson(lessonId: string): Promise<Row>;
  teacherScale(): Promise<ScaleCode>;
  onFlowProposal(proposal: { lesson_id: string; lesson_title: string; summary: string; flow: LessonFlowOutput & { minutes: number } }): void;
  /** A lesson worked out in the chat; RVP, goal, criteria and individualizations come only once the teacher saves it. */
  onLessonProposal(proposal: LessonDraftProposal): void;
  loadPlan(planId: string): Promise<Row>;
  /** A thematic plan from assistant 07; it opens in the lesson generator, nothing is saved. */
  onThematicPlanProposal(proposal: ThematicPlanProposal): void;
  db: Row;
  teacherId: string;
  today: Date;
}

export class AssistantError extends Error {}

/** What the chat hands the client to open the lesson generator with the plan's rows. */
export interface ThematicPlanProposal {
  summary: string;
  subject_id: string | null;
  subject_name: string;
  class_id: string | null;
  class_name: string | null;
  grade: string;
  months: string[];
  hours_per_week: number;
  plan: ThematicPlanOutput;
}

/**
 * What the chat hands the client to save a lesson worked out from an idea.
 * The RVP outcome, goal, criteria and individualizations are written only
 * when the teacher saves it (teacher's decision 9. 12. 2026).
 */
export interface LessonDraftProposal {
  /** The lesson the course is for (the lesson page's "Navrhnout průběh hodiny"); saving fills its course instead of creating a lesson. */
  lesson_id?: string | null;
  lesson_title?: string;
  plan_id: string | null;
  plan_name: string;
  summary: string;
  lesson: {
    title: string;
    topic: string;
    subject_name: string;
    grade: string;
    minutes: number;
    level_scale: ScaleCode;
  };
  design: LessonDesignOutput;
}

const str = { type: "string" };
const nullableStr = { type: ["string", "null"] };
const nullableInt = { type: ["integer", "null"] };

function tool(name: string, description: string, properties: Record<string, unknown>): ToolDefinition {
  return {
    type: "function",
    function: {
      name,
      description,
      strict: true,
      parameters: { type: "object", properties, required: Object.keys(properties), additionalProperties: false },
    },
  };
}

export const ASSISTANT_TOOLS: ToolDefinition[] = [
  tool(
    "asistent_napady_lekce",
    "Asistent pro nápady na lekci: tři různé nápady na hodinu (název, nosný nápad, co žáci dělají), ze kterých učitel vybere. Použij jako první krok, když učitel chce lekci a ještě si nevybral konkrétní nápad. Neptej se předem na cíle ani na RVP.",
    {
      zadani: { ...str, description: "Co učitel napsal, celé a jeho slovy." },
      predmet: nullableStr,
      rocnik: nullableStr,
      minuty: { type: "integer", enum: [45, 90] },
      uz_navrzene: { type: "array", items: str, description: "Názvy nápadů, které už učitel v tomto rozhovoru viděl (když chce další)." },
      lesson_id: { ...nullableStr, description: "Existující lekce z kontextu, ke které se průběh navrhuje; doplní předmět, ročník a schválený cíl. Jinak null." },
    },
  ),
  tool(
    "asistent_lekce",
    "Asistent pro návrh lekce: rozpracuje vybraný nápad do průběhu hodiny (tabulka po fázích E-U-R) a popisu aktivit. Pod odpovědí se ukáže návrh s tlačítkem Uložit jako lekci; výstup z RVP, cíl, kritéria a individualizaci doplní aplikace až při uložení.",
    {
      napad: { ...str, description: "Vybraný nápad: název a popis (z asistent_napady_lekce nebo jak ho popsal učitel)." },
      zadani: { ...nullableStr, description: "Co učitel původně napsal." },
      upravy: { ...nullableStr, description: "Úpravy, které učitel chce oproti předchozímu návrhu; jinak null." },
      plan_id: { ...nullableStr, description: "Tematický plán třídy z list_plans, když učitel jmenoval třídu a předmět. Jinak null (lekce se uloží do knihovny)." },
      lesson_id: { ...nullableStr, description: "Existující lekce z kontextu, pro kterou se navrhuje průběh; návrh se pak uloží do ní (tlačítko Uložit do lekce). Jinak null." },
      predmet: nullableStr,
      rocnik: nullableStr,
      minuty: { type: "integer", enum: [45, 90] },
    },
  ),
  tool(
    "asistent_cil",
    "Asistent pro výukové cíle (Nová taxonomie). rezim: jeden = cíl pro hodinu (až tři varianty), sada = šest cílů na úrovně 1–6 pro tematický celek, kontrola = posoudí cíl učitele, rozbor = cíle k výstupu z RVP nebo ŠVP. U lekce stačí lesson_id.",
    {
      rezim: { type: "string", enum: ["jeden", "sada", "kontrola", "rozbor"] },
      lesson_id: { ...nullableStr, description: "Lekce, ke které cíl patří; doplní předmět, ročník a výstup z RVP." },
      predmet: nullableStr,
      rocnik: { ...nullableStr, description: "Např. „7. ročník“ nebo název třídy." },
      tema: { ...nullableStr, description: "Co se žáci učí: pojem, princip, postup nebo dovednost." },
      vystup_rvp: { ...nullableStr, description: "Znění výstupu z RVP nebo ŠVP (doslova, z get_rvp), pokud je." },
      kompetence: nullableStr,
      cinnost: { ...nullableStr, description: "Co mají žáci se znalostí dělat, pokud to učitel ví." },
      uroven: { ...nullableInt, description: "Úroveň 1–6, pokud ji učitel chce." },
      cil_ucitele: { ...nullableStr, description: "U režimu kontrola: cíl, který učitel napsal." },
    },
  ),
  tool(
    "asistent_kriteria",
    "Asistent pro kritéria hodnocení a škálu: jedno kritérium hodnocení k cíli (pro učitele a pro žáky) a znění každého kroku jeho škály pro žáky (JČTÚ, u rámce Eduvia jeho škála), varování a varianty pro žáky s potřebami. U lekce stačí lesson_id.",
    {
      lesson_id: nullableStr,
      cil: { ...nullableStr, description: "Cíl pro učitele, když lekce není nebo jde o jiný cíl." },
      predmet: nullableStr,
      rocnik: nullableStr,
      poznamky: { ...nullableStr, description: "Přání učitele ke kritériím." },
      potreby: { type: "array", items: str, description: "Potřeby žáků bez jmen, jen když je učitel uvedl (např. „dyslexie: kratší zápis“)." },
    },
  ),
  tool(
    "asistent_prubeh_hodiny",
    "Asistent pro průběh hodiny: E-U-R (výchozí), 5E nebo Merrillovy principy; fáze s minutami, metodou, činností učitele a žáků, úrovní taxonomie a důkazem ke každému kritériu, materiály, miskoncepce, propustka. S lesson_id připraví návrh k uložení do lekce.",
    {
      lesson_id: nullableStr,
      cil: nullableStr,
      kriteria: { type: "array", items: str, description: "Kritéria pro učitele, když lekce není." },
      predmet: nullableStr,
      rocnik: nullableStr,
      minuty: { type: "integer", enum: [45, 90] },
      poznamky: { ...nullableStr, description: "Přání učitele (model E-U-R/5E/Merrill, metody, pomůcky)." },
    },
  ),
  tool(
    "asistent_tematicky_plan",
    "Asistent pro tematický plán: rozvrhne učivo předmětu pro ročník do měsíců a týdnů s očekávanými výsledky RVP ZV 2025 doslova (výsledky si načte sám). Návrh se učiteli ukáže jako tabulka s tlačítkem Otevřít v generátoru lekcí. Nic neukládá.",
    {
      predmet: { ...str, description: "Předmět, jak ho učitel napsal." },
      rocnik: { ...str, description: "Ročník nebo třída, např. 7. ročník, 4.B." },
      trida_id: { ...nullableStr, description: "Id třídy z list_classes, když ji učitel jmenoval." },
      od: { type: "string", enum: [...SCHOOL_MONTHS] },
      do: { type: "string", enum: [...SCHOOL_MONTHS] },
      hodin_tydne: { type: ["integer", "null"], description: "Hodin předmětu týdně, když je učitel řekl." },
      hodin_celkem: { type: ["integer", "null"], description: "Celkový počet hodin nebo lekcí za období, když ho učitel řekl (např. 10 lekcí)." },
      tematicka_oblast: { ...nullableStr, description: "Tematická oblast RVP nebo téma, když se plán má soustředit jen na ni." },
      ucebnice: nullableStr,
      poznamky: { ...nullableStr, description: "Text ŠVP nebo dosavadního plánu, který učitel vložil, a jeho přání." },
    },
  ),
  tool(
    "asistent_zpetna_vazba",
    "Asistent pro slovní hodnocení: návrh slovní zpětné vazby nebo hodnocení na vysvědčení pro jednoho žáka z jeho portfolia (úrovně u kritérií a důkazy o učení v období). Žák jen pod přezdívkou. Nic neukládá.",
    {
      student_id: { ...str, description: "Id žáka z search nebo get_class_levels." },
      obdobi: { type: "string", enum: ["1", "2", "rok"], description: "1. pololetí, 2. pololetí, celý rok." },
      rezim: { type: "string", enum: ["zpetna_vazba", "vysvedceni"] },
      pro_koho: { type: "string", enum: ["zak", "rodice"] },
      pokyny: { ...nullableStr, description: "Přání učitele (délka, na co se zaměřit)." },
    },
  ),
  tool("asistent_radce", "Rádce pro slovní hodnocení: zpětná vazba k textu slovního hodnocení podle Vysvědčení JINAK; nic nepřepisuje.", {
    text: str,
    rocnik: nullableStr,
    rezim: { type: "string", enum: ["zpetna_vazba", "vysvedceni"] },
  }),
];

export const ASSISTANT_TOOL_NAMES = new Set(ASSISTANT_TOOLS.map((t) => t.function.name));

function byPosition(a: Row, b: Row) {
  return (a.position ?? a.sort_order + 1) - (b.position ?? b.sort_order + 1);
}

/** Subject, grade, RVP outcome, goal and criteria of a lesson, for any assistant. */
function lessonFacts(lesson: Row) {
  const goal = lesson.lesson_goals?.[0]?.educational_goals ?? null;
  return {
    subject: lesson.courses?.subjects?.name ?? "",
    grade: gradeFromClassName(lesson.courses?.classes ?? lesson.lesson_classes?.[0]?.classes),
    // Only a coded outcome is RVP; an uncoded one is the school's ŠVP.
    rvp: isRvpOutcome(lesson.rvp_outcome) ? lesson.rvp_outcome : "",
    title: lesson.title as string,
    goal: goal?.title ?? "",
    successCriterion: goal?.success_criterion ?? "",
    contexts: ((goal?.learning_contexts ?? []) as string[]).filter(Boolean),
    criteria: [...(goal?.evaluation_criteria ?? [])].sort(byPosition) as Row[],
  };
}

function goalVariants(out: GoalOutput) {
  return (out.goals ?? [])
    .filter((g) => g.teacher?.trim())
    .map((g) => {
      const t = cleanTaxonomy(g.level, g.process, g.dimension);
      return {
        cil_pro_ucitele: g.teacher,
        cil_pro_zaky: g.pupil,
        uroven: t.level,
        proces: t.process,
        dimenze: t.dimension,
        kontext_uceni: g.contexts ?? [],
        kriterium_splneni: g.success_criterion,
        kompetence: g.competences ?? [],
        proc: g.why,
      };
    });
}

/** Ideas first (teacher's decision 9. 12. 2026): three lessons to pick from, nothing formal yet. */
/** The approved goal and evaluation criterion of an existing lesson, for the prompts. */
function approvedGoal(facts: ReturnType<typeof lessonFacts> | null): string {
  if (!facts?.goal) return "";
  return [
    `Cíl: ${facts.goal}`,
    facts.successCriterion ? `Kritérium hodnocení: ${facts.successCriterion}` : "",
    facts.contexts.length ? `Kontext učení, který učitel zvolil (nápady stav na něm, každý nápad na jednom z nich): ${facts.contexts.join(" | ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

async function lessonIdeas(args: Row, h: AssistantHelpers) {
  const lesson = args.lesson_id ? await h.loadLesson(String(args.lesson_id)) : null;
  const facts = lesson ? lessonFacts(lesson) : null;
  const request = String(args.zadani ?? "").trim() || (facts ? `Průběh hodiny k lekci ${facts.title}` : "");
  if (!request) throw new AssistantError("Chybí, co chce učitel učit.");
  const minutes = args.minuty === 90 ? 90 : 45;
  const { system, user } = lessonIdeasPrompt({
    request: facts ? `${request}\nLekce: ${facts.title}${lesson?.description ? ` – ${lesson.description}` : ""}` : request,
    subject: String(args.predmet ?? "") || facts?.subject || "",
    grade: String(args.rocnik ?? "") || facts?.grade || "",
    goal: approvedGoal(facts),
    minutes,
    avoid: (Array.isArray(args.uz_navrzene) ? args.uz_navrzene : []).map(String).filter(Boolean),
  });
  const out = await structuredCompletion<LessonIdeasOutput>({ system, user, schema: LESSON_IDEAS_SCHEMA, temperature: 0.9 });
  const ideas = (out.ideas ?? []).filter((i) => i.title?.trim()).slice(0, 3);
  if (!ideas.length) throw new AssistantError("Nápady se nepodařilo vymyslet.");
  return {
    asistent: "Asistent pro nápady na lekci",
    jak_odpovedet:
      "Nabídni nápady v číslovaném seznamu: tučně název, za ním dvě až tři celé věty z nosny_napad a co_zaci_delaji (ne jednu zkrácenou), ať si učitel hodinu představí; nic nepřidávej. Na konci se jednou otázkou zeptej, který nápad má rozpracovat, nebo jestli vymyslet další. Neptej se na cíle, výstupy RVP ani kritéria.",
    napady: ideas.map((i) => ({ nazev: i.title, nosny_napad: i.hook, co_zaci_delaji: i.pupils_do, proc_funguje: i.why })),
  };
}

/**
 * The picked idea worked out (assistant 08): the course of the lesson by
 * E-U-R and the activities, shown under the answer with "Uložit jako lekci".
 * The RVP outcome, goal, criteria and individualizations come only on save.
 */
async function designLesson(args: Row, h: AssistantHelpers) {
  const idea = String(args.napad ?? "").trim();
  if (!idea) throw new AssistantError("Chybí nápad, který se má rozpracovat.");
  const target = args.lesson_id ? await h.loadLesson(String(args.lesson_id)) : null;
  const facts = target ? lessonFacts(target) : null;
  const plan = !target && args.plan_id ? await h.loadPlan(String(args.plan_id)) : null;
  const subject = String(args.predmet ?? "") || facts?.subject || plan?.subjects?.name || "";
  const grade = String(args.rocnik ?? "")
    ? gradeFromClassName(String(args.rocnik)) || String(args.rocnik)
    : facts?.grade || gradeFromClassName(plan?.classes);
  const minutes = args.minuty === 90 ? 90 : 45;
  const { system, user } = lessonDesignPrompt({
    idea,
    request: String(args.zadani ?? ""),
    subject,
    grade,
    minutes,
    changes: String(args.upravy ?? ""),
    goal: approvedGoal(facts),
  });
  const design = cleanLessonDesign(await structuredCompletion<LessonDesignOutput>({ system, user, schema: LESSON_DESIGN_SCHEMA }), minutes);
  if (!design.phases.length) throw new AssistantError("Lekci se nepodařilo rozpracovat.");
  const title = facts?.title || design.title || idea.split(/[.:\n]/)[0].slice(0, 80);
  const scale = await h.teacherScale();
  if (target) {
    h.onLessonProposal({
      lesson_id: String(target.id),
      lesson_title: facts!.title,
      plan_id: target.course_id ?? null,
      plan_name: target.courses?.name ?? "",
      summary: `Průběh hodiny: ${title}`,
      lesson: { title, topic: design.topic, subject_name: subject, grade, minutes, level_scale: scale },
      design: { ...design, title },
    });
    return {
      asistent: "Asistent pro návrh lekce",
      zobrazeni:
        "Pod tvou odpovědí se učiteli ukáže celý průběh: tabulka, popis aktivit podle E-U-R, příprava, úpravy pro různé žáky a tlačítko Uložit do lekce. Nic z toho v textu neopakuj.",
      jak_odpovedet: `Napiš jen dvě až tři věty: jednou větou nosný nápad hodiny a jednou větou, že tlačítkem Uložit do lekce se průběh uloží do lekce ${facts!.title} (cíl a kritérium zůstanou, jak je učitel schválil). Nabídni, že cokoli upravíš. Nepiš tabulku, cíl ani kritéria.`,
      nazev: title,
      prehled: design.overview,
      faze: design.phases.map((p) => `${p.name} (${p.minutes} min)`),
    };
  }
  h.onLessonProposal({
    plan_id: plan?.id ?? null,
    plan_name: plan?.name ?? "Knihovna lekcí",
    summary: `Nová lekce: ${title}`,
    lesson: { title, topic: design.topic, subject_name: subject, grade, minutes, level_scale: scale },
    design: { ...design, title },
  });
  return {
    asistent: "Asistent pro návrh lekce",
    zobrazeni:
      "Pod tvou odpovědí se učiteli ukáže celý návrh: přehled, tabulka průběhu, popis aktivit podle E-U-R, příprava, úpravy pro různé žáky a tlačítko Uložit jako lekci. Nic z toho v textu neopakuj.",
    jak_odpovedet:
      "Napiš jen dvě až tři věty: jednou větou nosný nápad hodiny a jednou větou, že výstup z RVP, cíl, kritéria a individualizaci pro žáky s potřebami doplní Tiny při uložení" +
      (plan ? ` (lekce se uloží do plánu ${plan.name})` : " (lekce se uloží do knihovny lekcí)") +
      ". Nabídni, že cokoli upravíš. Nepiš tabulku, cíl ani kritéria.",
    nazev: title,
    prehled: design.overview,
    faze: design.phases.map((p) => `${p.name} (${p.minutes} min)`),
  };
}

export async function runAssistantTool(name: string, args: Row, h: AssistantHelpers): Promise<unknown> {
  if (name === "asistent_lekce") return designLesson(args, h);
  if (name === "asistent_napady_lekce") return lessonIdeas(args, h);
  const lesson = args.lesson_id ? await h.loadLesson(args.lesson_id) : null;
  const facts = lesson ? lessonFacts(lesson) : null;
  const subject = String(args.predmet ?? "") || facts?.subject || "";
  const grade = String(args.rocnik ?? "") ? gradeFromClassName(String(args.rocnik)) || String(args.rocnik) : facts?.grade || "";

  switch (name) {
    case "asistent_tematicky_plan": {
      const from = SCHOOL_MONTHS.indexOf(args.od);
      const to = SCHOOL_MONTHS.indexOf(args.do);
      const months = SCHOOL_MONTHS.slice(Math.max(0, from), (to >= from ? to : SCHOOL_MONTHS.length - 1) + 1) as string[];
      const weeks = months.reduce((n, m) => n + (MONTH_WEEKS[m] ?? 4), 0);
      const total = Number(args.hodin_celkem) > 0 ? Math.min(400, Math.round(Number(args.hodin_celkem))) : null;
      // A total ("10 lekcí") counts; hours per week come from it when the teacher did not say them.
      const hoursPerWeek = Math.min(10, Math.max(1, Math.round(Number(args.hodin_tydne) || (total ? total / weeks : 1)) || 1));
      const { data: cls } = args.trida_id
        ? await h.db.from("classes").select("id, name").eq("id", args.trida_id).eq("teacher_id", h.teacherId).maybeSingle()
        : { data: null };
      const gradeText = String(args.rocnik ?? "") || cls?.name || "";
      const found = await searchRvp({ subject: subject || null, stage: rvpStageOf(gradeText), query: args.tematicka_oblast ?? null, limit: 80 });
      if (!found.subject) throw new AssistantError("Předmět v RVP ZV 2025 nenacházím. Napište ho prosím, jak se jmenuje v RVP.");
      if (!found.outcomes.length) throw new AssistantError("K předmětu a stupni jsem ve výstupech RVP nic nenašel.");
      const input = {
        subject: found.subject.name,
        grade: grade || gradeText,
        months,
        hoursPerWeek,
        totalHours: total ?? undefined,
        outcomes: found.outcomes.slice(0, 80),
        area: args.tematicka_oblast ?? undefined,
        textbook: args.ucebnice ?? undefined,
        notes: args.poznamky ? String(args.poznamky).slice(0, 20_000) : undefined,
      };
      const { system, user } = thematicPlanPrompt(input);
      const plan = cleanThematicPlan(await structuredCompletion<ThematicPlanOutput>({ system, user, schema: THEMATIC_PLAN_SCHEMA }), input);
      if (!plan.rows.length) throw new AssistantError("Asistent plán nesestavil. Zkuste upřesnit období nebo téma.");
      const { data: subjects } = await h.db.from("subjects").select("id, name").eq("teacher_id", h.teacherId);
      const wanted = found.subject.name.toLowerCase();
      const own = (subjects ?? []).find((s: Row) => s.name.toLowerCase() === wanted || s.name.toLowerCase().includes(wanted) || wanted.includes(s.name.toLowerCase()));
      h.onThematicPlanProposal({
        summary: plan.summary,
        subject_id: own?.id ?? null,
        subject_name: found.subject.name,
        class_id: cls?.id ?? null,
        class_name: cls?.name ?? null,
        grade: input.grade,
        months,
        hours_per_week: hoursPerWeek,
        plan,
      });
      return {
        asistent: "Asistent pro tematický plán",
        zobrazeni: "Pod tvou odpovědí se učiteli ukáže tabulka plánu a tlačítko Otevřít v generátoru lekcí. Tabulku v textu neopakuj, shrň ji v pár větách i s upozorněními. Neptej se, jestli plán otevřít: tlačítko je pod odpovědí. Konkrétní data nebo týdny nejmenuj, kalendář školy neznáš; lekce jdou v plánu po sobě a do měsíců je rozvrhne učitel v generátoru lekcí.",
        zdroj: `RVP ZV 2025, ${found.subject.name}`,
        rozpocet_hodin: total ?? planHoursBudget(months, hoursPerWeek),
        hodin_v_planu: plan.rows.reduce((n, r) => n + r.hours, 0),
        shrnuti: plan.summary,
        temata: plan.rows.map((r) => `${r.month} ${r.week}: ${r.topic}`),
        pokryte_vysledky: plan.covered,
        nepokryte_kody: plan.uncovered,
        upozorneni: plan.warnings,
      };
    }
    case "asistent_cil": {
      const mode = args.rezim;
      if (mode === "kontrola") {
        const goal = String(args.cil_ucitele ?? "").trim() || facts?.goal || "";
        if (!goal) throw new AssistantError("Chybí cíl ke kontrole.");
        const { system, user } = goalCheckPrompt({ goal, subject, grade });
        const r = await structuredCompletion<GoalCheckOutput>({ system, user, schema: GOAL_CHECK_SCHEMA, temperature: 0.2 });
        const t = cleanTaxonomy(r.level, r.process, r.dimension);
        return {
          asistent: "Asistent pro výukové cíle (kontrola cíle)",
          cil: goal,
          uroven: t.level,
          proces: t.process,
          dimenze: t.dimension,
          odhad: r.estimate,
          verdikt: r.verdict,
          co_upravit: r.issues ?? [],
          navrhy: (r.suggestions ?? []).map((s) => ({ cil_pro_ucitele: s.teacher, cil_pro_zaky: s.pupil, ...cleanTaxonomy(s.level, s.process, s.dimension) })),
          poznamka: r.note,
        };
      }
      const base = {
        subject,
        grade,
        rvpOutcome: String(args.vystup_rvp ?? "") || facts?.rvp || "",
        context: [String(args.tema ?? ""), facts ? `Lekce: ${facts.title}` : ""].filter(Boolean).join("\n") || facts?.title || "",
        competences: String(args.kompetence ?? ""),
        action: String(args.cinnost ?? "") || undefined,
      };
      if (!base.context && !base.rvpOutcome) throw new AssistantError("Chybí téma nebo výstup z RVP.");
      if (mode === "sada") {
        // One goal per level 1–6, as assistant 01 does for a thematic plan.
        const levels = [1, 2, 3, 4, 5, 6];
        const outs = await Promise.all(
          levels.map(async (level) => {
            const { system, user } = goalPrompt({ ...base, level });
            return goalVariants(await structuredCompletion<GoalOutput>({ system, user, schema: GOAL_SCHEMA }))[0] ?? null;
          }),
        );
        return { asistent: "Asistent pro výukové cíle (sada cílů)", cile: outs.filter(Boolean) };
      }
      const { system, user } = goalPrompt({
        ...base,
        level: typeof args.uroven === "number" && args.uroven >= 1 && args.uroven <= 6 ? args.uroven : null,
        ...(mode === "rozbor" ? { action: [base.action, "Nejdřív rozlož výstup na výkony (dimenze, úroveň, proces), cíle navrhni k nim."].filter(Boolean).join(" ") } : {}),
      });
      const variants = goalVariants(await structuredCompletion<GoalOutput>({ system, user, schema: GOAL_SCHEMA }));
      if (!variants.length) throw new AssistantError("Cíl se nepodařilo formulovat.");
      return { asistent: mode === "rozbor" ? "Asistent pro výukové cíle (rozbor výstupu RVP)" : "Asistent pro výukové cíle", varianty: variants };
    }

    case "asistent_kriteria": {
      const goal = String(args.cil ?? "").trim() || facts?.goal || "";
      if (!goal) throw new AssistantError("Chybí cíl, ke kterému mají kritéria být. Nejdřív ho formulujte (asistent_cil).");
      const scale: ScaleCode = facts?.criteria[0]?.level_scale ?? (await h.teacherScale());
      const { system, user } = criteriaPrompt({
        goal,
        grade,
        subject,
        notes: String(args.poznamky ?? ""),
        svpNeeds: Array.isArray(args.potreby) ? args.potreby.map(String).slice(0, 5) : [],
        scale,
      });
      const r = await structuredCompletion<CriteriaOutput>({ system, user, schema: scale === "eduvia" ? criteriaSchema("eduvia") : CRITERIA_SCHEMA });
      const codes = levelCodes(scale);
      return {
        asistent: "Asistent pro kritéria hodnocení a škálu",
        skala: scale === "eduvia" ? "Eduvia (D, C, B−, B+, A, Z)" : "JČTÚ",
        cil: goal,
        varovani: r.warnings ?? [],
        kriteria: (r.criteria ?? [])
          .filter((c) => c.teacher?.trim())
          .slice(0, 1)
          .map((c) => ({
            pro_ucitele: c.teacher,
            pro_zaky: c.pupil,
            // Lowest step first, as propose_lesson_update takes them back.
            skala_pro_zaky: codes.map((code) => c.scale?.[code] ?? ""),
            chovani: c.behaviour,
            varianty_pro_potreby: c.svp_variants ?? [],
          })),
      };
    }

    case "asistent_prubeh_hodiny": {
      const goal = String(args.cil ?? "").trim() || facts?.goal || "";
      const criteria = facts?.criteria.length
        ? facts.criteria.map((c: Row) => c.teacher_text || c.description)
        : (Array.isArray(args.kriteria) ? args.kriteria : []).map(String).filter(Boolean);
      if (!goal || criteria.length === 0) throw new AssistantError("Průběh hodiny potřebuje cíl a kritéria lekce.");
      const minutes = args.minuty === 90 ? 90 : 45;
      const { system, user } = lessonFlowPrompt({ goal, criteria, subject, grade, minutes, notes: String(args.poznamky ?? "") });
      const flow = await structuredCompletion<LessonFlowOutput>({ system, user, schema: LESSON_FLOW_SCHEMA });
      if (lesson) {
        h.onFlowProposal({ lesson_id: lesson.id, lesson_title: lesson.title, summary: `Průběh hodiny (${flow.model}) pro lekci ${lesson.title}`, flow: { ...flow, minutes } });
      }
      return {
        asistent: "Asistent pro průběh hodiny",
        ...(lesson ? { ulozeni: "Učitel vidí návrh s tlačítkem Uložit do lekce." } : {}),
        model: flow.model,
        proc: flow.why,
        faze: flow.phases,
        materialy: flow.materials,
        miskoncepce: flow.watch_out,
        propustka: flow.exit_ticket,
      };
    }

    case "asistent_zpetna_vazba": {
      const period = schoolPeriods(h.today).find((p) => p.id === args.obdobi) ?? schoolPeriods(h.today)[0];
      const mode = args.rezim === "vysvedceni" ? "certificate" : "feedback";
      const { data: profile } = await h.db.from("profiles").select("evaluation_defaults").eq("id", h.teacherId).maybeSingle();
      const defaults = (profile?.evaluation_defaults ?? {}) as { tone?: string; length?: string };
      const material = await buildEvaluationInput(
        h.db,
        h.teacherId,
        {
          studentId: args.student_id,
          dateFrom: period.from,
          dateTo: period.to,
          preferences: args.pokyny ?? "",
          tone: defaults.tone,
          length: defaults.length,
          audience: args.pro_koho,
        },
        mode,
      );
      if (!material) return { asistent: "Asistent pro slovní hodnocení", poznamka: `Žák nemá v období ${period.label} žádné důkazy ani úrovně, z čeho psát.` };
      const { system, user } = evaluationPrompt(material.input);
      const r = await structuredCompletion<EvaluationOutput>({ system, user, schema: EVALUATION_SCHEMA });
      return {
        asistent: "Asistent pro slovní hodnocení",
        obdobi: period.label,
        zak: material.pupil.nickname,
        podklady: { dukazy: material.input.proofs.length, urovne: material.input.levels.length },
        text: (r.sentences ?? []).map((s) => s.text?.trim()).filter(Boolean).join(" "),
        k_overeni: r.to_verify ?? [],
        doporuceni_mimo_text: r.recommendations_outside ?? [],
        ulozeni: "Uložit a schválit jde v Hodnocení (Nové hodnocení).",
      };
    }

    case "asistent_radce": {
      const text = String(args.text ?? "").trim().slice(0, 8000);
      if (!text) throw new AssistantError("Chybí text ke kontrole.");
      const r = await runReview({ text, grade, mode: args.rezim === "vysvedceni" ? "certificate" : "feedback" });
      return {
        asistent: "Rádce pro formulace slovního hodnocení",
        co_se_povedlo: r.went_well,
        pripominky: r.comments,
        jazykove_chyby: r.language_errors,
        styl: r.style_issues,
        nabidka: r.offers,
      };
    }
  }
  throw new AssistantError("Neznámý asistent.");
}
