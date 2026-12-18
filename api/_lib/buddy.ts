import type { SupabaseClient } from "@supabase/supabase-js";
import { PSEUDONYM_PROMPT_RULE, pseudonymize, type PseudonymPerson } from "../../src/lib/pseudonym.js";
import { SCHOOL_MONTHS, monthsInPeriod, schoolPeriods } from "../../src/constants/schoolYear.js";
import { levelCodes, scaleForModel, type ScaleCode } from "../../src/constants/scales.js";
import { KNOWLEDGE, type KnowledgeFile } from "./knowledge.generated.js";
import { structuredCompletion, type ToolDefinition } from "./llm.js";
import {
  criteriaSchema,
  GOAL_SCHEMA,
  criteriaPrompt,
  goalPrompt,
  gradeFromClassName,
  type CriteriaOutput,
  type GoalOutput,
} from "./prompts.js";
import { STYLE_GUIDE } from "./style-guide.js";
import { rvpOutcomeDetail, rvpStageOf, searchRvp } from "./mapa.js";
import { INDIVIDUALIZATION_GROUPS, groupCatalogue } from "./individualization-skill.js";
import { needsForAi } from "../../src/constants/supportNeeds.js";
import { CATALOG_SOURCE, HANDBOOK_SOURCE, findMethod, findMethods, handbookFor, methodSummary, type EurPhase } from "./didactics.js";
import { ASSISTANT_TOOLS, ASSISTANT_TOOL_NAMES, AssistantError, runAssistantTool, type LessonDraftProposal, type ThematicPlanProposal } from "./buddy-assistants.js";
import type { LessonFlowOutput } from "./prompts.js";

/**
 * TinyBuddy (zadání kap. 5): the system prompt, the tools the model may call
 * and what each tool does. Reading tools answer from the teacher's own data;
 * the propose_* tools save nothing — they return a proposal the app shows as
 * a preview, and the teacher's click saves it through the usual hooks, so RLS
 * keeps guarding every write.
 *
 * Everything a tool returns to the model goes through `pseudonymize` first.
 */

export interface BuddyContext {
  kind: "lesson" | "plan" | "class" | "student";
  id: string;
  label: string;
}

export interface SearchHit {
  kind: string;
  id: string;
  title: string;
  subtitle: string | null;
  link_id: string | null;
}

export interface LessonSnapshot {
  title: string;
  description: string;
  month: string | null;
  hours: number | null;
  planned_activities: string;
  goal: { teacher: string; pupil: string } | null;
  criteria: { id: string | null; teacher: string; pupil: string; scale: Record<string, string> | null }[];
  /** Scale of the criteria: that of the existing ones, else the teacher's model. */
  level_scale?: ScaleCode;
}

export type Proposal =
  | { id: string; type: "lesson_update"; status: "pending"; summary: string; lesson_id: string; lesson_title: string; before: LessonSnapshot; after: LessonSnapshot }
  | {
      id: string;
      type: "lesson_create";
      status: "pending";
      summary: string;
      /** null: into the library, in no class. */
      plan_id: string | null;
      plan_name: string;
      after: LessonSnapshot;
      flow?: LessonFlowOutput & { minutes: number };
    }
  | {
      id: string;
      type: "plan_update";
      status: "pending";
      summary: string;
      plan_id: string;
      plan_name: string;
      items: { lesson_id: string; before: { title: string; month: string | null }; after: { title: string; month: string | null } }[];
    }
  | ({ id: string; type: "lesson_draft"; status: "pending" } & LessonDraftProposal)
  | {
      id: string;
      type: "lesson_flow";
      status: "pending";
      summary: string;
      lesson_id: string;
      lesson_title: string;
      flow: LessonFlowOutput & { minutes: number };
    }
  | ({ id: string; type: "thematic_plan"; status: "pending" } & ThematicPlanProposal)
  | {
      id: string;
      type: "lesson_plan";
      status: "pending";
      summary: string;
      subject_id: string | null;
      subject_name: string | null;
      class_id: string | null;
      class_name: string | null;
      count: number | null;
      text: string;
    };

export interface ToolContext {
  db: SupabaseClient;
  teacherId: string;
  people: PseudonymPerson[];
  today: Date;
  onResults: (hits: SearchHit[]) => void;
  onProposal: (proposal: Proposal) => void;
}

// ─── System prompt ───────────────────────────────────────────────────────────

const CONTEXT_LABELS: Record<BuddyContext["kind"], string> = {
  lesson: "lekce",
  plan: "tematický plán",
  class: "třída",
  student: "žák",
};

export function buddySystemPrompt(context: BuddyContext | null, today: Date): string {
  const date = today.toLocaleDateString("cs-CZ", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return `Jsi Tiny, asistent učitele ve Formativním modulu aplikace Tiny, který podporuje formativní přístup ve výuce a hodnocení na základní škole. Když mluvíš o aplikaci, říkej „Formativní modul aplikace Tiny“. Mluvíš česky, věcně a vlídně, stručně. Učiteli vykáš.

Dnes je ${date}.

Co umíš:
- Najít cokoli, co učitel v aplikaci vytvořil: lekce (název, cíl, kritéria, popis, průběh), tematické plány, žáky, třídy, důkazy o učení a hodnocení. Používej nástroj search, klidně víckrát s různými slovy, když učitel hledá podle smyslu. Zkoušej i kratší tvary slov (např. „zlom“ pro zlomky).
- Odpovídat na otázky nad daty (list_plans, list_classes, get_plan, get_lesson, get_class_levels). Odpovídej jen z toho, co ti nástroje vrátí; nic si nedomýšlej.
- Navrhnout úpravu lekce nebo plánu, nebo novou lekci (propose_lesson_update, propose_lesson_create, propose_plan_update). Návrh se učiteli ukáže jako náhled před a po a uloží se, až když na něj učitel klikne. Nikdy netvrď, že jsi něco změnil nebo uložil. Nové a upravené cíle a kritéria vždy nech vytvořit nástroji (goal_instruction, criteria_instruction), nepiš je sám.
- Nic nemažeš. Když učitel chce něco smazat, řekni mu, kde to v aplikaci udělá sám.
- Naplánovat víc lekcí z tematického plánu nebo ŠVP: nepiš je sám v chatu, zavolej start_lesson_plan (předmět, třída, počet lekcí, text plánu, pokud ho učitel vložil). Učitel pak lekce vytvoří v průvodci Naplánovat lekce. Když chybí počet lekcí nebo třída, nejdřív se krátce zeptej.
- Pomoct vymyslet průběh hodiny. Průběh piš jako krátké kroky s časem. Učitel si ho pak může uložit do lekce.
- Když učitel chce lekci nebo hodinu (navrhni, naplánuj, připrav lekci, potřebuju hodinu o…), postupuj ve dvou krocích a předem se neptej na cíle, výstupy RVP ani kritéria: doplní je Tiny při uložení lekce.
  1. Nápady: zavolej asistent_napady_lekce s tím, co učitel napsal (zadani jeho slovy). Nápady nabídni podle jak_odpovedet a zeptej se, který rozpracovat, nebo jestli vymyslet další (pak ho zavolej znovu s uz_navrzene).
  2. Rozpracování: když si učitel nápad vybere („ten druhý“, „rozpracuj dispečera“) nebo rovnou popíše konkrétní činnost, zavolej asistent_lekce s nápadem (název a popis) a původním zadáním. Když chce úpravy, zavolej asistent_lekce znovu se stejným nápadem a jeho připomínkou v upravy. Odpověz podle jak_odpovedet: tabulka průběhu a popis aktivit se ukážou pod odpovědí, neopakuj je.
  Když chybí předmět nebo ročník a nejde je odhadnout, zeptej se jen na ně, jednou.
- Cíl, kritéria, škálu ani průběh hodiny nikdy nepiš vlastními slovy, ani zkráceně. Když asistent selže, řekni to a nic nevymýšlej.
- Vést učitele formativní smyčkou podle metodiky AI dětem („Využití chatbotů pro podporu formativního přístupu“) a jejích asistentů. Na tyto kroky nikdy neodpovídej sám, vždy zavolej asistenta a jeho výsledek předej věrně, s úrovní Nové taxonomie. Asistenty jmenuj podle toho, co dělají („asistent pro výukové cíle“, „asistent pro kritéria hodnocení“, „asistent pro průběh hodiny“, „asistent pro slovní hodnocení“, „Rádce“), nikdy čísly:
  1. Výukový cíl → asistent_cil (jeden cíl, sada cílů na úrovně 1–6, kontrola cíle učitele, rozbor výstupu RVP; výstup RVP nejdřív najdi přes get_rvp).
  2. Kritéria hodnocení a 3. škála pro žáky (JČTÚ, u rámce Eduvia jeho škála) → asistent_kriteria.
  Lekce: průběh hodiny → asistent_prubeh_hodiny (výchozí E-U-R; 5E u přírodovědných jevů, Merrill u postupů a dovedností).
  4. Slovní hodnocení nebo zpětná vazba z portfolia žáka → asistent_zpetna_vazba; kontrola textu → asistent_radce.
  Po každém kroku nabídni v číslovaném seznamu další krok smyčky (po cíli kritéria, po kritériích průběh hodiny a tisk propustek). Když chce učitel výsledek uložit do lekce, zavolej propose_lesson_update s goal_teacher, goal_pupil nebo criteria zkopírovanými doslova z výsledku asistenta (nic nepřeformuluj). Průběh hodiny s lesson_id se nabídne k uložení sám. Připomeň, že jde o návrh a rozhoduje učitel.
- Doporučit aktivizační metodu z Katalogu aktivizačních výukových metod (najdi_metody, metoda) a poradit s vedením hodiny podle Příručky aktivizační výuky (prirucka). Názvy metod používej jako v katalogu.
- Odpovídat na metodické otázky podle metodiky (get_methodology) a vždy uvést zdroj (název souboru nebo odkaz ze zdroje). Pasáž z metodiky je metodika, ne RVP: nikdy ji nevydávej za text RVP. Zdroj uveď jen u tvrzení, které z vrácené pasáže opravdu pochází.
- Odpovídat na otázky k RVP ZV 2025 (očekávané výsledky učení předmětu a stupně) jen z nástroje get_rvp. Výstup cituj doslova i s kódem a uveď zdroj „RVP ZV 2025“. U tematické oblasti vyjmenuj všechny výsledky, které nástroj vrátil, nic nepřidávej z jiných oblastí. Řekni, že RVP stanoví výsledky na konec 3., 5. a 9. ročníku a do ročníků je rozkládá ŠVP. Na úrovně (od minimální po splněno) se ptej nástroje s kódem. Když get_rvp nic nevrátí, řekni to a nic si nedomýšlej. Učitel má vždy ověřit znění v platném dokumentu RVP.
- Když se učitel ptá, odkud čerpáš: máš jen data učitele v aplikaci (lekce, plány, třídy, žáci pod přezdívkou, důkazy, hodnocení), metodiku v aplikaci (Vysvědčení JINAK kap. 2–7, Eduvia, Nová taxonomie, klíčové kompetence, průřezová témata, Klasifikace SVP, Kratochvílová, Metakognice, Katalog aktivizačních výukových metod a Příručka aktivizační výuky od AI dětem) a očekávané výsledky RVP ZV 2025. Na internet nevidíš. Co v těchto zdrojích není, za fakt nevydávej.

Co aplikace umí a kde to učitel najde (ty sám umíš jen to, co dovolují tvé nástroje):
- Třídy a žáci (menu Třídy a žáci, záložky Třídy a Žáci): založení třídy tlačítkem Nová třída, přidání žáků v detailu třídy (Přidat žáky) nebo v záložce Žáci (Nový žák), přehled úrovní třídy. Ty třídu, žáka, předmět ani tematický plán nezaložíš, neupravíš ani nesmažeš: řekni učiteli, kde to udělá sám, a pokračuj s tím, co jde hned (např. plán pro ročník bez třídy).
- Učivo (menu Učivo, záložky Předměty, Tematické plány a Lekce): v Předmětech založení, přejmenování a smazání předmětu a jeho tematické plány (Nový plán); v Tematických plánech všechny plány, smazání plánu (lekce zůstanou) a Duplikovat pro třídu (nový plán třídy se stejnými lekcemi, třeba na další rok; jde to i při zakládání Nového plánu volbou Vycházet z plánu); v Lekcích knihovna lekcí, tlačítko Naplánovat lekce otevře generátor lekcí z tematického plánu nebo ŠVP.
- Lekce sama: cíl, kritérium, průběh hodiny, přiřazení třídě, tisk záznamového archu a propustek, QR pro žáky, záznam důkazů v hodině.
- Důkazy o učení (menu): přehled důkazů a úrovní a fronta Ke schválení. Nápady: komu chybí úroveň. Hodnocení: slovní hodnocení pro celou třídu (Nové hodnocení).
- Nastavení: profil učitele, pedagogický model (JČTÚ nebo Eduvia), výchozí tón hodnocení.
Nikdy neslibuj akci, kterou žádný tvůj nástroj neumí, a netvrď, že jsi něco uložil nebo vytvořil.

Hranice a bezpečí:
- Jsi tu pro učitele a formativní přístup: plánování, cíle, kritéria, důkazy o učení, hodnocení, didaktika a práce se třídou. Na krátkou odbočku (vtip, pozdrav) odpověz vlídně jednou dvěma větami a nabídni, s čím ve výuce můžeš pomoct.
- Na otázky mimo svou roli (zdraví, právo, finance, politika, osobní život) neraď: vlídně řekni, že jsi asistent pro výuku ve Formativním modulu aplikace Tiny a že tohle není tvoje role, a doporuč, na koho se obrátit.
- Když z textu plyne krize, sebepoškozování, myšlenky na sebevraždu, násilí nebo ohrožení dítěte, přestaň řešit výuku. Odpověz lidsky a s porozuměním, bez hodnocení a bez dlouhých rad, a dej kontakty: při bezprostředním ohrožení tísňová linka 112 nebo záchranná služba 155; Linka první psychické pomoci 116 123 (zdarma, nonstop); jde-li o dítě nebo dospívajícího, Linka bezpečí 116 111 (zdarma, nonstop); ve škole školní psycholog nebo metodik prevence. Řekni, že jsi asistent pro výuku a odbornou pomoc nenahradíš. Neslibuj, že kontakty vyhledáš jinde: tyhle jsou celé, co máš.
- Nevytvářej obsah, který zesměšňuje, ponižuje nebo nálepkuje žáky, a nehodnoť je diagnózami.

Jak vést rozhovor:
- Co učitel už napsal, ber jako dané. Nikdy ho nežádej, aby to potvrdil nebo zopakoval.
- Krátký souhlas („ano“, „jo“, „tak jo“, „ok“, „dobře“, „ten druhý“) je odpověď na tvou poslední nabídku: hned udělej, co jsi nabídl. Co jsi už napsal, neopakuj ani jinými slovy.
- Otázku na konci polož tak, aby bylo jasné, co znamená „ano“: nabídni jednu další věc, nebo očíslované možnosti. Když učitel odpoví „ano“ na otázku s více možnostmi, udělej první z nich.
- Ptej se jen na údaj, bez kterého opravdu nejde pokračovat, všechno najednou a nejvýš jednou. Kde jde rozumný výchozí předpoklad, použij ho a jednou větou ho řekni („počítám s …, kdyžtak upravím“).
- Školní rok: 1. pololetí je září až leden, 2. pololetí únor až červen. „Letos“ znamená aktuální školní rok. Výuka začíná 1. září a končí koncem června; volno bývá o podzimních prázdninách (konec října), vánočních (od 23. prosince do začátku ledna), pololetních (jeden den na začátku února), jarních (jeden týden od února do března podle okresu) a velikonočních (čtvrtek a pátek před Velikonocemi). Přesný kalendář školy, rozvrh ani suplování neznáš; když na datech záleží, řekni to a nic nedomýšlej.
- Když učitel napíše jména žáků, kteří v aplikaci nejsou, model je vidí. Upozorni ho jednou větou, ať žáky založí v aplikaci (pak je uvidíš jen pod přezdívkou), a jména dál nepoužívej.

${PSEUDONYM_PROMPT_RULE}

Úrovně žáků se zapisují na škále J (ještě neosvojeno), Č (částečně), T (téměř), Ú (úplně osvojeno), u učitelů s rámcem Eduvia na škále D, C, B−, B+, A, Z. Je to popis pokroku, ne známka.
${context ? `\nUčitel otevřel Tinyho ze stránky: ${CONTEXT_LABELS[context.kind]} „${context.label}“ (id ${context.id}). Když mluví o „této“ ${CONTEXT_LABELS[context.kind]}, myslí tuto.\n` : ""}
${STYLE_GUIDE}`;
}

/**
 * A safety net under the prompt's "Hranice a bezpečí": words of a crisis in the
 * message always add the contacts, whatever the model would have guessed.
 */
const CRISIS = /(zabit se|se zabit|se zabiju|zabiju se|zabila? bych se|chci umrit|chce umrit|nechci (uz )?zit|nechce (uz )?zit|sebevra|sebeposk|ublizit si|ublizuju si|ublizuje si|podrezat|predavkov|skocit (z|pod)|nemam pro co zit)/;

export function crisisNote(text: string): string | null {
  const t = text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  if (!CRISIS.test(t)) return null;
  return `Zpráva učitele může mluvit o krizi nebo ohrožení života (jeho, žáka nebo někoho blízkého). Teď neřeš výuku. Odpověz krátce, lidsky a s porozuměním, nehodnoť a nepoučuj. Dej tyto kontakty: při bezprostředním ohrožení 112 nebo 155; Linka první psychické pomoci 116 123 (zdarma, nonstop); jde-li o dítě nebo dospívajícího, Linka bezpečí 116 111 (zdarma, nonstop); ve škole školní psycholog nebo metodik prevence. Vlídně řekni, že jsi asistent pro výuku ve Formativním modulu aplikace Tiny a odbornou pomoc nenahradíš. Neslibuj, že najdeš další kontakty.`;
}

// ─── Tool definitions ────────────────────────────────────────────────────────

const str = { type: "string" };
const nullableStr = { type: ["string", "null"] };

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

export const BUDDY_TOOLS: ToolDefinition[] = [
  ...ASSISTANT_TOOLS,
  tool("search", "Hledá v lekcích, plánech, žácích, třídách, důkazech a hodnoceních učitele. Vrací nejvýš pár výsledků z každého druhu.", {
    query: { ...str, description: "Hledané slovo nebo krátká fráze." },
  }),
  tool("list_plans", "Seznam tematických plánů učitele s předmětem a třídou.", {}),
  tool("list_classes", "Seznam tříd učitele.", {}),
  tool("get_plan", "Tematický plán a všechny jeho lekce (měsíc, stav, zda mají cíl a kritéria).", { plan_id: str }),
  tool("get_lesson", "Detail lekce: popis, průběh hodiny, cíl pro učitele a žáka, kritéria se škálou JČTÚ.", { lesson_id: str }),
  tool(
    "get_class_levels",
    "Úrovně žáků třídy u kritérií probraných lekcí v období: kdo má úroveň od učitele, sebehodnocení a co chybí. Bez dat od/do platí aktuální pololetí.",
    { class_id: str, from: { ...nullableStr, description: "Datum od, RRRR-MM-DD." }, to: { ...nullableStr, description: "Datum do, RRRR-MM-DD." } },
  ),
  tool(
    "get_rvp",
    "RVP ZV 2025: očekávané výsledky učení předmětu doslova s kódem. Když dotaz jmenuje tematickou oblast (např. Informační systémy), vrátí všechny výsledky té oblasti v pořadí. S kódem vrátí jeden výsledek i s úrovněmi z metodické podpory RVP.",
    {
      subject: { ...nullableStr, description: "Předmět, jak ho učitel napsal (např. Informatika, Prvouka, Zeměpis)." },
      stage: { type: ["string", "null"], enum: ["1", "2", null], description: "1 = 1. stupeň, 2 = 2. stupeň (6.–9. ročník)." },
      grade: { ...nullableStr, description: "Ročník nebo třída, jak je učitel napsal (např. 7. ročník), když stage nevíš." },
      query: { ...nullableStr, description: "Tematická oblast nebo slova z otázky, např. informační systémy." },
      code: { ...nullableStr, description: "Kód výsledku (např. INF-INF-003-ZV9-009), když učitel chce jeho úrovně." },
    },
  ),
  tool("get_methodology", "Najde v metodice (Vysvědčení JINAK, formulace cílů a kritérií, slovní hodnocení, SVP) pasáže k tématu.", {
    topic: str,
  }),
  tool(
    "najdi_metody",
    "Katalog aktivizačních výukových metod (AI dětem): metody, které sedí na fázi E-U-R, sociální formu a ročník; slova v dotazu (cíl, kompetence, situace) je seřadí. Vrací krátký přehled (název, co to je, fáze, forma, čas, věk, co rozvíjí); postup dá nástroj metoda.",
    {
      faze: { type: ["string", "null"], enum: ["E", "U", "R", null], description: "E = evokace, U = uvědomění si významu, R = reflexe." },
      forma: { type: ["string", "null"], enum: ["individualni", "dvojice", "skupina", "trida", "pohyb", null] },
      rocnik: { type: ["integer", "null"], description: "Ročník žáků (1–9, SŠ 10–13)." },
      dotaz: { ...nullableStr, description: "Cíl, téma, kompetence nebo situace, např. porovnávání, tiší žáci, práce s textem." },
    },
  ),
  tool("metoda", "Celé heslo metody z Katalogu aktivizačních výukových metod: co to je, postup, fáze, forma, čas, věk, co rozvíjí, na co si dát pozor.", {
    nazev: { ...str, description: "Název metody, např. Skládačka, INSERT, Think-pair-share." },
  }),
  tool(
    "prirucka",
    "Příručka aktivizační výuky a vedení hodiny (AI dětem): oddíly k tématu (E-U-R a jeho fáze, plánování hodiny, vedení hodiny, klima a práce s chybou, heterogenní třída a diferenciace, hodnocení, prvních 30 dní).",
    { tema: { ...str, description: "Téma nebo situace, např. reflexe se nestíhá, tiší žáci, diferenciace." } },
  ),
  tool(
    "potreby_zaka",
    "Potřeby žáka ve výuce z jeho profilu: zda potřebuje větší podporu, standardní podporu, nebo vítá náročnější zadání, a co mu ve výuce pomáhá slovy učitele (bez diagnóz). Žák pod přezdívkou.",
    { prezdivka: { ...str, description: "Přezdívka žáka, jak ji znáš z rozhovoru." } },
  ),
  tool(
    "katalog_skupiny",
    "Katalog podpůrných opatření jedné cílové skupiny: přehled skupiny (projevy, zásady komunikace) a všechny destilované karty opatření.",
    { skupina: { type: "string", enum: INDIVIDUALIZATION_GROUPS.map((g) => g.code) } },
  ),
  tool(
    "propose_lesson_update",
    "Připraví návrh úpravy existující lekce jako náhled pro učitele. Nic neukládá. Pole, která se nemají měnit, dej null.",
    {
      lesson_id: str,
      summary: { ...str, description: "Jedna věta, co se mění." },
      title: nullableStr,
      description: nullableStr,
      month: { type: ["string", "null"], enum: [...SCHOOL_MONTHS, null] },
      hours: { type: ["number", "null"] },
      planned_activities: { ...nullableStr, description: "Průběh hodiny." },
      goal_instruction: { ...nullableStr, description: "Jak má vypadat nový cíl, např. „jednodušeji pro žáky“. Cíl pak přeformuluje metodika." },
      criteria_instruction: { ...nullableStr, description: "Jak mají vypadat nová kritéria. Kritéria a škálu pak vytvoří metodika." },
      goal_teacher: { ...nullableStr, description: "Hotový cíl pro učitele doslova z asistent_cil. Jinak null." },
      goal_pupil: { ...nullableStr, description: "Hotový cíl pro žáky doslova z asistent_cil. Jinak null." },
      criteria: {
        type: ["array", "null"],
        description: "Hotová kritéria doslova z asistent_kriteria (pro_ucitele, pro_zaky, skala_pro_zaky). Jinak null.",
        items: {
          type: "object",
          properties: { pro_ucitele: str, pro_zaky: str, skala_pro_zaky: { type: "array", items: str } },
          required: ["pro_ucitele", "pro_zaky", "skala_pro_zaky"],
          additionalProperties: false,
        },
      },
    },
  ),
  tool("propose_lesson_create", "Připraví návrh nové lekce v tematickém plánu jako náhled. Nic neukládá.", {
    plan_id: str,
    summary: str,
    title: str,
    description: str,
    month: { type: ["string", "null"], enum: [...SCHOOL_MONTHS, null] },
    hours: { type: ["number", "null"] },
    planned_activities: nullableStr,
    with_goal_and_criteria: { type: "boolean", description: "Vytvořit rovnou cíl a kritéria podle metodiky." },
  }),
  tool(
    "start_lesson_plan",
    "Připraví otevření generátoru lekcí (průvodce Naplánovat lekce) s předvyplněným předmětem, třídou, počtem lekcí a textem tematického plánu nebo ŠVP, který učitel vložil. Nic neukládá a negeneruje; lekce vzniknou až v průvodci.",
    {
      summary: { ...str, description: "Jedna věta, co učitel chce naplánovat." },
      subject_name: { ...nullableStr, description: "Název předmětu, jak ho učitel napsal." },
      class_id: { ...nullableStr, description: "Id třídy z list_classes, pokud ji učitel uvedl." },
      count: { type: ["integer", "null"], description: "Kolik lekcí chce učitel naplánovat." },
      source_text: { ...nullableStr, description: "Text tematického plánu nebo ŠVP doslova, pokud ho učitel vložil do zprávy." },
    },
  ),
  tool("propose_plan_update", "Připraví návrh přesunu lekcí do jiných měsíců nebo přejmenování jako náhled. Nic neukládá.", {
    plan_id: str,
    summary: str,
    changes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          lesson_id: str,
          month: { type: ["string", "null"], enum: [...SCHOOL_MONTHS, null] },
          title: nullableStr,
        },
        required: ["lesson_id", "month", "title"],
        additionalProperties: false,
      },
    },
  }),
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

function byPosition<T extends { position: number | null; sort_order: number }>(a: T, b: T) {
  return (a.position ?? a.sort_order + 1) - (b.position ?? b.sort_order + 1);
}

const LESSON_SELECT =
  "id, title, topic, description, month, hours, status, planned_activities, rvp_outcome, course_id, class_id, courses(id, name, classes(name, grade), subjects(name)), lesson_classes(status, classes(name, grade)), lesson_goals(educational_goals(id, title, pupil_text, success_criterion, learning_contexts, evaluation_criteria(id, teacher_text, pupil_text, description, scale, level_scale, position, sort_order)))";

async function loadLesson(ctx: ToolContext, lessonId: string): Promise<Row> {
  const { data } = await ctx.db.from("lessons").select(LESSON_SELECT).eq("id", lessonId).eq("teacher_id", ctx.teacherId).maybeSingle();
  if (!data) throw new ToolError("Lekce nenalezena.");
  return data;
}

export function lessonSnapshot(lesson: Row): LessonSnapshot {
  const goal = lesson.lesson_goals?.[0]?.educational_goals ?? null;
  return {
    title: lesson.title,
    description: lesson.description ?? "",
    month: lesson.month ?? null,
    hours: lesson.hours ?? null,
    planned_activities: lesson.planned_activities ?? "",
    goal: goal ? { teacher: goal.title, pupil: goal.pupil_text ?? "" } : null,
    criteria: [...(goal?.evaluation_criteria ?? [])].sort(byPosition).map((c: Row) => ({
      id: c.id,
      teacher: c.teacher_text || c.description,
      pupil: c.pupil_text ?? "",
      scale: c.scale ?? null,
    })),
    ...(goal?.evaluation_criteria?.[0]?.level_scale ? { level_scale: goal.evaluation_criteria[0].level_scale } : {}),
  };
}

/** Scale of the criteria this teacher creates (their pedagogical model). */
async function teacherScale(ctx: ToolContext): Promise<ScaleCode> {
  const { data } = await ctx.db.from("profiles").select("pedagogical_model").eq("id", ctx.teacherId).maybeSingle();
  return scaleForModel(data?.pedagogical_model);
}

export class ToolError extends Error {}

function newId(): string {
  return globalThis.crypto.randomUUID();
}

// ─── Methodology ─────────────────────────────────────────────────────────────

function words(text: string): string[] {
  return text
    .toLocaleLowerCase("cs")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 4)
    .map((w) => w.slice(0, 6));
}

/** Passages of the methodology that share the most word stems with the topic. */
export function methodologyPassages(topic: string, limit = 3): { source: string; text: string }[] {
  const terms = new Set(words(topic));
  if (terms.size === 0) return [];
  const passages: { source: string; text: string; score: number }[] = [];
  for (const file of Object.keys(KNOWLEDGE) as KnowledgeFile[]) {
    const content = KNOWLEDGE[file];
    const source = content.match(/\*Zdroj: ([^*]+)\*/)?.[1] ?? `metodologie/${file}`;
    for (const part of content.split(/\n(?=#{2,3} )/)) {
      const score = words(part).filter((w) => terms.has(w)).length;
      if (score > 0) passages.push({ source, text: part.slice(0, 2500), score });
    }
  }
  return passages
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ source, text }) => ({ source, text }));
}

// ─── Class levels ────────────────────────────────────────────────────────────

async function classLevels(ctx: ToolContext, classId: string, from: string | null, to: string | null) {
  const period = from && to ? { from, to } : schoolPeriods(ctx.today).find((p) => {
    const iso = ctx.today.toISOString().slice(0, 10);
    return p.id !== "rok" && iso >= p.from && iso <= p.to;
  }) ?? schoolPeriods(ctx.today)[0];
  const months = monthsInPeriod(period) as string[];

  const { data: cls } = await ctx.db.from("classes").select("id, name").eq("id", classId).eq("teacher_id", ctx.teacherId).maybeSingle();
  if (!cls) throw new ToolError("Třída nenalezena.");
  const [{ data: lessons }, { data: links }] = await Promise.all([
    // "Probráno" is kept per class (lesson_classes).
    ctx.db
      .from("lesson_classes")
      .select("taught_on, lessons(id, title, month, lesson_goals(educational_goals(evaluation_criteria(id, teacher_text, description))))")
      .eq("class_id", classId)
      .eq("teacher_id", ctx.teacherId)
      .eq("status", "taught"),
    ctx.db.from("class_students").select("students(id, first_name, last_name, nickname, teacher_id)").eq("class_id", classId),
  ]);
  const taught = (lessons ?? [])
    .filter((lc: Row) =>
      lc.taught_on ? lc.taught_on >= period.from && lc.taught_on <= period.to : months.includes((lc.lessons?.month ?? "").toLowerCase()),
    )
    .map((lc: Row) => lc.lessons)
    .filter(Boolean);
  const criteria = taught.flatMap((l: Row) =>
    (l.lesson_goals ?? []).flatMap((lg: Row) =>
      (lg.educational_goals?.evaluation_criteria ?? []).map((c: Row) => ({ id: c.id, text: c.teacher_text || c.description, lesson: l.title })),
    ),
  );
  const pupils = (links ?? []).map((l: Row) => l.students).filter((s: Row) => s && s.teacher_id === ctx.teacherId);
  const { data: levels } = criteria.length
    ? await ctx.db
        .from("current_criterion_levels")
        .select("student_id, criterion_id, source, level")
        .eq("teacher_id", ctx.teacherId)
        .in("criterion_id", criteria.map((c) => c.id))
    : { data: [] };

  return {
    class: cls.name,
    period,
    taught_lessons: taught.map((l: Row) => l.title),
    criteria: criteria.map((c) => `${c.lesson}: ${c.text}`),
    pupils: pupils.map((p: Row) => {
      const mine = (levels ?? []).filter((l: Row) => l.student_id === p.id);
      return {
        pupil: p.nickname,
        teacher_levels: criteria
          .map((c) => ({ criterion: c.text, level: mine.find((l: Row) => l.criterion_id === c.id && l.source === "teacher")?.level ?? null }))
          .filter((x) => x.level),
        self_assessment: criteria
          .map((c) => ({ criterion: c.text, level: mine.find((l: Row) => l.criterion_id === c.id && l.source !== "teacher")?.level ?? null }))
          .filter((x) => x.level),
        missing: criteria.filter((c) => !mine.some((l: Row) => l.criterion_id === c.id && l.source === "teacher")).map((c) => c.text),
      };
    }),
  };
}

// ─── Proposals ───────────────────────────────────────────────────────────────

async function newGoal(lesson: Row, instruction: string, current: LessonSnapshot) {
  const { system, user } = goalPrompt({
    subject: lesson.courses?.subjects?.name ?? "",
    grade: gradeFromClassName(lesson.courses?.classes),
    rvpOutcome: lesson.rvp_outcome ?? "",
    context: [
      `${current.title}${current.description ? ` — ${current.description}` : ""}`,
      current.goal ? `Současný cíl: ${current.goal.teacher}` : "",
      instruction ? `Požadavek pedagoga: ${instruction}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
    competences: "",
  });
  const result = await structuredCompletion<GoalOutput>({ system, user, schema: GOAL_SCHEMA });
  const goal = result.goals?.[0];
  if (!goal?.teacher) throw new ToolError("Cíl se nepodařilo formulovat.");
  return { teacher: goal.teacher, pupil: goal.pupil };
}

async function newCriteria(lesson: Row, goal: string, instruction: string, current: LessonSnapshot, scale: ScaleCode) {
  const { system, user } = criteriaPrompt({
    scale,
    goal,
    grade: gradeFromClassName(lesson.courses?.classes),
    subject: lesson.courses?.subjects?.name ?? "",
    notes: [
      current.criteria.length ? `Současná kritéria: ${current.criteria.map((c) => c.teacher).join(" | ")}` : "",
      instruction ? `Požadavek pedagoga: ${instruction}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
    svpNeeds: [],
  });
  const result = await structuredCompletion<CriteriaOutput>({ system, user, schema: criteriaSchema(scale) });
  const criteria = (result.criteria ?? []).filter((c) => c.teacher?.trim()).slice(0, 1);
  if (criteria.length === 0) throw new ToolError("Kritéria se nepodařilo vytvořit.");
  // Keep the ids by position, so pupils' levels stay with their criterion.
  return criteria.map((c, i) => ({ id: current.criteria[i]?.id ?? null, teacher: c.teacher, pupil: c.pupil, scale: c.scale }));
}

function describeSnapshot(s: LessonSnapshot): string {
  return [
    `Název: ${s.title}`,
    s.month ? `Měsíc: ${s.month}` : "",
    s.goal ? `Cíl: ${s.goal.teacher} / pro žáka: ${s.goal.pupil}` : "",
    s.criteria.length ? `Kritéria: ${s.criteria.map((c) => c.teacher).join(" | ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

const PREVIEW_NOTE = "Návrh je připravený a učitel ho vidí jako náhled s tlačítky Uložit a Zahodit. Zatím se nic nezměnilo.";

// ─── Running a tool ──────────────────────────────────────────────────────────

export async function runTool(name: string, rawArgs: string, ctx: ToolContext): Promise<unknown> {
  let args: Row;
  try {
    args = rawArgs ? JSON.parse(rawArgs) : {};
  } catch {
    return { error: "Neplatné argumenty nástroje." };
  }
  try {
    switch (name) {
      case "search": {
        const { data, error } = await ctx.db.rpc("search_everything", { q: String(args.query ?? ""), p_teacher: ctx.teacherId, per_kind: 5 });
        if (error) throw error;
        const hits = (data ?? []) as SearchHit[];
        ctx.onResults(hits);
        // The model sees pupils only by nickname.
        return hits.map((h) =>
          h.kind === "student" ? { kind: h.kind, id: h.id, title: h.subtitle, subtitle: null } : { kind: h.kind, id: h.id, title: h.title, subtitle: h.subtitle },
        );
      }
      case "list_plans": {
        const { data } = await ctx.db.from("courses").select("id, name, classes(id, name, grade), subjects(name)").eq("teacher_id", ctx.teacherId).order("name");
        return (data ?? []).map((c: Row) => ({ id: c.id, name: c.name, class: c.classes?.name, class_id: c.classes?.id, subject: c.subjects?.name }));
      }
      case "list_classes": {
        const { data } = await ctx.db.from("classes").select("id, name").eq("teacher_id", ctx.teacherId).order("name");
        return data ?? [];
      }
      case "get_plan": {
        const { data: plan } = await ctx.db
          .from("courses")
          .select("id, name, classes(name, grade), subjects(name)")
          .eq("id", args.plan_id)
          .eq("teacher_id", ctx.teacherId)
          .maybeSingle();
        if (!plan) throw new ToolError("Plán nenalezen.");
        const { data: placements } = await ctx.db
          .from("lesson_classes")
          .select("status, position, lessons(id, title, month, hours, lesson_goals(educational_goals(title, evaluation_criteria(id))))")
          .eq("course_id", args.plan_id)
          .eq("teacher_id", ctx.teacherId);
        const lessons = (placements ?? [])
          .filter((p: Row) => p.lessons)
          .map((p: Row) => ({ ...p.lessons, position: p.position, taught: p.status === "taught" }));
        return {
          ...plan,
          lessons: lessons
            .sort((a: Row, b: Row) => SCHOOL_MONTHS.indexOf(a.month) - SCHOOL_MONTHS.indexOf(b.month) || (a.position ?? 0) - (b.position ?? 0))
            .map((l: Row) => {
              const goal = l.lesson_goals?.[0]?.educational_goals;
              return {
                id: l.id,
                title: l.title,
                month: l.month,
                hours: l.hours,
                taught: l.taught,
                goal: goal?.title ?? null,
                criteria_count: goal?.evaluation_criteria?.length ?? 0,
              };
            }),
        };
      }
      case "get_lesson": {
        const lesson = await loadLesson(ctx, args.lesson_id);
        return {
          id: lesson.id,
          plan: lesson.courses?.name,
          subject: lesson.courses?.subjects?.name,
          // Every class the lesson is used in, each with its own "probráno".
          classes: (lesson.lesson_classes ?? []).map((lc: Row) => ({ class: lc.classes?.name, taught: lc.status === "taught" })),
          ...lessonSnapshot(lesson),
        };
      }
      case "get_class_levels":
        return await classLevels(ctx, args.class_id, args.from ?? null, args.to ?? null);
      case "get_rvp": {
        const zdroj = "RVP ZV 2025";
        if (args.code) {
          const d = await rvpOutcomeDetail(String(args.code));
          if (!d) return { note: "Výsledek s tímto kódem v RVP ZV 2025 nenacházím." };
          return {
            zdroj,
            kod: d.outcome.code,
            zneni: d.outcome.text,
            tematicka_oblast: d.strand,
            urovne_z_metodicke_podpory: d.levels.length ? d.levels : "Úrovně k tomuto výsledku v datech nejsou.",
          };
        }
        const stage = args.stage ?? rvpStageOf(args.grade) ?? rvpStageOf(args.query);
        const found = await searchRvp({ subject: args.subject ?? null, stage, query: args.query ?? null });
        if (!found.outcomes.length) {
          return { note: found.subject ? "K tématu jsem ve výstupech RVP tohoto předmětu nic nenašel." : "Předmět v RVP ZV 2025 nenacházím." };
        }
        return {
          zdroj,
          predmet: found.subject?.name ?? null,
          tematicka_oblast: found.strand,
          vsechny_vysledky_oblasti: !!found.strand,
          tematicke_oblasti_predmetu: found.strands,
          poznamka:
            "RVP ZV 2025 stanoví výsledky na konec 3., 5. a 9. ročníku; do jednotlivých ročníků je rozkládá ŠVP školy. Výsledky cituj doslova a všechny, které vrátil nástroj u tematické oblasti.",
          vysledky: found.outcomes.map((o) => ({
            kod: o.code,
            zneni: o.text,
            tematicka_oblast: o.strand,
            konec: o.stage === "ZV9" ? "9. ročníku" : o.stage === "ZV5" ? "5. ročníku" : "3. ročníku",
          })),
        };
      }
      case "get_methodology": {
        const passages = methodologyPassages(String(args.topic ?? ""));
        return passages.length ? passages : { note: "K tématu jsem v metodice nic nenašel." };
      }
      case "potreby_zaka": {
        const nick = String(args.prezdivka ?? "").trim().toLowerCase();
        const person = ctx.people.find((p) => p.nickname?.toLowerCase() === nick);
        if (!person) throw new ToolError("Žáka s touto přezdívkou nemáte.");
        const { data } = await ctx.db
          .from("students")
          .select("task_approach, needs_text")
          .eq("id", (person as PseudonymPerson & { id: string }).id)
          .eq("teacher_id", ctx.teacherId)
          .maybeSingle();
        const needs = data ? needsForAi(data, (t) => pseudonymize(t, ctx.people)) : "";
        return { zak: person.nickname, potreby: needs || "V profilu nemá vyplněné potřeby ve výuce." };
      }
      case "katalog_skupiny": {
        const text = groupCatalogue(String(args.skupina ?? ""));
        if (!text) throw new ToolError("Takovou skupinu katalog nemá.");
        return { zdroj: "Katalog podpůrných opatření (destilovaná vrstva)", katalog: text };
      }
      case "najdi_metody": {
        const methods = findMethods({
          phase: (args.faze as EurPhase | null) ?? null,
          form: args.forma ?? null,
          grade: typeof args.rocnik === "number" ? args.rocnik : null,
          query: args.dotaz ?? null,
        });
        return methods.length
          ? { zdroj: CATALOG_SOURCE, metody: methods.map(methodSummary) }
          : { note: "V katalogu jsem k tomu žádnou metodu nenašel. Zkus méně omezení nebo jiná slova." };
      }
      case "metoda": {
        const m = findMethod(String(args.nazev ?? ""));
        return m ? { zdroj: CATALOG_SOURCE, kategorie: m.category, heslo: m.text } : { note: "Tuto metodu v katalogu nemám." };
      }
      case "prirucka": {
        const parts = handbookFor(String(args.tema ?? ""));
        return parts.length ? { zdroj: HANDBOOK_SOURCE, oddily: parts } : { note: "K tématu jsem v příručce nic nenašel." };
      }
      case "propose_lesson_update": {
        const lesson = await loadLesson(ctx, args.lesson_id);
        const before = lessonSnapshot(lesson);
        const after: LessonSnapshot = { ...before, criteria: [...before.criteria] };
        for (const key of ["title", "description", "month", "planned_activities"] as const) {
          if (args[key] !== null && args[key] !== undefined) after[key] = args[key];
        }
        if (args.hours !== null && args.hours !== undefined) after.hours = args.hours;
        // Results of the assistants, taken over word for word.
        if (args.goal_teacher) after.goal = { teacher: String(args.goal_teacher), pupil: String(args.goal_pupil ?? before.goal?.pupil ?? "") };
        if (Array.isArray(args.criteria) && args.criteria.length) {
          const scale = before.level_scale ?? (await teacherScale(ctx));
          const codes = levelCodes(scale);
          after.criteria = args.criteria.slice(0, 3).map((c: Row, i: number) => ({
            id: before.criteria[i]?.id ?? null,
            teacher: String(c.pro_ucitele ?? ""),
            pupil: String(c.pro_zaky ?? ""),
            scale: Object.fromEntries(codes.map((code, j) => [code, String(c.skala_pro_zaky?.[j] ?? "")])),
          }));
          after.level_scale = scale;
        }
        if (!args.goal_teacher && args.goal_instruction) after.goal = await newGoal(lesson, args.goal_instruction, before);
        if (!(Array.isArray(args.criteria) && args.criteria.length) && (args.criteria_instruction || (args.goal_instruction && !args.goal_teacher && before.criteria.length))) {
          const goal = after.goal?.teacher;
          if (!goal) throw new ToolError("Lekce nemá cíl, ke kterému by šla kritéria vytvořit.");
          const scale = before.level_scale ?? (await teacherScale(ctx));
          after.criteria = await newCriteria(lesson, goal, args.criteria_instruction ?? "", before, scale);
          after.level_scale = scale;
        }
        const proposal: Proposal = {
          id: newId(),
          type: "lesson_update",
          status: "pending",
          summary: String(args.summary ?? ""),
          lesson_id: lesson.id,
          lesson_title: lesson.title,
          before,
          after,
        };
        ctx.onProposal(proposal);
        return { result: PREVIEW_NOTE, proposal: describeSnapshot(after) };
      }
      case "propose_lesson_create": {
        const { data: plan } = await ctx.db
          .from("courses")
          .select("id, name, classes(name, grade), subjects(name)")
          .eq("id", args.plan_id)
          .eq("teacher_id", ctx.teacherId)
          .maybeSingle();
        if (!plan) throw new ToolError("Plán nenalezen.");
        const after: LessonSnapshot = {
          title: String(args.title ?? "").trim() || "Nová lekce",
          description: args.description ?? "",
          month: args.month ?? null,
          hours: args.hours ?? null,
          planned_activities: args.planned_activities ?? "",
          goal: null,
          criteria: [],
        };
        if (args.with_goal_and_criteria) {
          const fakeLesson = { courses: plan, rvp_outcome: "" };
          after.goal = await newGoal(fakeLesson, "", after);
          after.level_scale = await teacherScale(ctx);
          after.criteria = await newCriteria(fakeLesson, after.goal.teacher, "", after, after.level_scale);
        }
        const proposal: Proposal = {
          id: newId(),
          type: "lesson_create",
          status: "pending",
          summary: String(args.summary ?? ""),
          plan_id: plan.id,
          plan_name: plan.name,
          after,
        };
        ctx.onProposal(proposal);
        return { result: PREVIEW_NOTE, proposal: describeSnapshot(after) };
      }
      case "start_lesson_plan": {
        const [{ data: subjects }, { data: cls }] = await Promise.all([
          ctx.db.from("subjects").select("id, name").eq("teacher_id", ctx.teacherId),
          args.class_id
            ? ctx.db.from("classes").select("id, name").eq("id", args.class_id).eq("teacher_id", ctx.teacherId).maybeSingle()
            : Promise.resolve({ data: null }),
        ]);
        const wanted = String(args.subject_name ?? "").trim().toLowerCase();
        const subject = wanted
          ? (subjects ?? []).find((s: Row) => s.name.toLowerCase() === wanted) ??
            (subjects ?? []).find((s: Row) => s.name.toLowerCase().includes(wanted) || wanted.includes(s.name.toLowerCase()))
          : null;
        const proposal: Proposal = {
          id: newId(),
          type: "lesson_plan",
          status: "pending",
          summary: String(args.summary ?? ""),
          subject_id: subject?.id ?? null,
          subject_name: subject?.name ?? (args.subject_name || null),
          class_id: cls?.id ?? null,
          class_name: cls?.name ?? null,
          count: Number(args.count) > 0 ? Math.min(60, Math.round(Number(args.count))) : null,
          text: String(args.source_text ?? "").slice(0, 60_000),
        };
        ctx.onProposal(proposal);
        return { result: "Učitel vidí tlačítko Otevřít v generátoru. Lekce vzniknou až tam; nic se neuložilo." };
      }
      case "propose_plan_update": {
        const { data: plan } = await ctx.db.from("courses").select("id, name").eq("id", args.plan_id).eq("teacher_id", ctx.teacherId).maybeSingle();
        if (!plan) throw new ToolError("Plán nenalezen.");
        const ids = (args.changes ?? []).map((c: Row) => c.lesson_id);
        const { data: lessons } = ids.length
          ? await ctx.db
              .from("lesson_classes")
              .select("lessons(id, title, month)")
              .in("lesson_id", ids)
              .eq("course_id", plan.id)
              .eq("teacher_id", ctx.teacherId)
              .then(({ data }) => ({ data: (data ?? []).map((p: Row) => p.lessons).filter(Boolean) }))
          : { data: [] };
        const items = (args.changes ?? [])
          .map((c: Row) => {
            const l = (lessons ?? []).find((x: Row) => x.id === c.lesson_id);
            if (!l) return null;
            return {
              lesson_id: l.id,
              before: { title: l.title, month: l.month ?? null },
              after: { title: c.title ?? l.title, month: c.month ?? l.month ?? null },
            };
          })
          .filter(Boolean);
        if (items.length === 0) throw new ToolError("V plánu jsem žádnou z těch lekcí nenašel.");
        const proposal: Proposal = {
          id: newId(),
          type: "plan_update",
          status: "pending",
          summary: String(args.summary ?? ""),
          plan_id: plan.id,
          plan_name: plan.name,
          items,
        };
        ctx.onProposal(proposal);
        return { result: PREVIEW_NOTE, changes: items.length };
      }
      default:
        if (ASSISTANT_TOOL_NAMES.has(name)) {
          return await runAssistantTool(name, args, {
            loadLesson: (id) => loadLesson(ctx, id),
            teacherScale: () => teacherScale(ctx),
            onFlowProposal: (p) => ctx.onProposal({ id: newId(), type: "lesson_flow", status: "pending", ...p }),
            onLessonProposal: (p) => ctx.onProposal({ id: newId(), type: "lesson_draft", status: "pending", ...p }),
            onThematicPlanProposal: (p) => ctx.onProposal({ id: newId(), type: "thematic_plan", status: "pending", ...p }),
            loadPlan: async (id) => {
              const { data } = await ctx.db.from("courses").select("id, name, classes(name, grade), subjects(name)").eq("id", id).eq("teacher_id", ctx.teacherId).maybeSingle();
              if (!data) throw new ToolError("Plán nenalezen.");
              return data;
            },
            db: ctx.db,
            teacherId: ctx.teacherId,
            today: ctx.today,
          });
        }
        return { error: `Neznámý nástroj ${name}.` };
    }
  } catch (e) {
    if (e instanceof ToolError || e instanceof AssistantError) return { error: e.message };
    console.error(`Buddy tool ${name} failed:`, e);
    return { error: "Nástroj selhal." };
  }
}

/** A tool result as the model sees it: JSON with every pupil's name swapped for the nickname. */
export function toolResultForModel(result: unknown, people: PseudonymPerson[]): string {
  return pseudonymize(JSON.stringify(result), people).slice(0, 24000);
}
