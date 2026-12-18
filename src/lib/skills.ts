/**
 * Buddy's skills (dovednosti): picked from the plus in the field or typed as
 * `@lekce`. The skill travels as a mention at the start of the message, so the
 * conversation keeps it; the server reads it with `parseSkill` and narrows
 * Buddy's tools and instructions. No imports: `/api` uses this file too.
 */

export type SkillId = "lekce" | "tematicky-plan" | "hodnoceni" | "individualizace" | "rvp" | "didaktik";

export interface Skill {
  id: SkillId;
  label: string;
  /** One line under the label on the welcome page. */
  hint: string;
  /** The field's hint once the skill is picked: how to start. */
  placeholder: string;
  /** Skills still in preparation show in the menu but cannot be picked. */
  ready: boolean;
}

export const SKILLS: Skill[] = [
  {
    id: "lekce",
    label: "Naplánovat lekci",
    hint: "Navrhne průběh hodiny aktivizační formou a propojí s RVP.",
    placeholder: "Co chcete učit a v jaké třídě? Třeba: „Zlomky v 6. třídě, ať si žáci něco vyrobí.“",
    ready: true,
  },
  {
    id: "tematicky-plan",
    label: "Navrhnout tematický plán",
    hint: "Vytvoří tematický plán na zadaný počet hodin a vytvoří lekce.",
    placeholder: "Napište předmět, ročník a počet hodin. Třeba: „Informatika, 7. ročník, 10 hodin do pololetí.“",
    ready: true,
  },
  {
    id: "hodnoceni",
    label: "Navrhnout hodnocení",
    hint: "Na základě proběhlých lekcí a důkazů o učení navrhne hodnocení.",
    placeholder: "Pro koho a za jaké období? Třeba: „Slovní hodnocení z matematiky za 1. pololetí pro 4.A.“",
    ready: true,
  },
  {
    id: "individualizace",
    label: "Individualizovat",
    hint: "Poradí, jak podpořit žáka se speciálními vzdělávacími potřebami.",
    placeholder: "Kterému žákovi a s čím chcete pomoci? Třeba: „Jak podpořit Adama při čtení delšího zadání?“",
    ready: true,
  },
  {
    id: "rvp",
    label: "Poradit se s RVP",
    hint: "Pomůže porozumět Rámcovému vzdělávacímu programu.",
    placeholder: "Na co se chcete v RVP podívat? Třeba: „Jaké výsledky učení má informatika na 2. stupni?“",
    ready: true,
  },
  {
    id: "didaktik",
    label: "Brainstormovat s didaktickým rádcem",
    hint: "Pomůže přemýšlet nad strukturou lekce a didaktickými metodami.",
    placeholder: "Nad čím přemýšlíte? Třeba: „Jak oživit evokaci v hodině o fotosyntéze?“",
    ready: true,
  },
];

export function getSkill(id: string | null | undefined): Skill | null {
  return SKILLS.find((s) => s.id === id) ?? null;
}

/** "@lekce Navrhni…" → the skill and the rest of the text. Only a known mention at the start counts. */
export function parseSkill(text: string): { skill: Skill | null; text: string } {
  const m = /^\s*@([a-z-]+)(?:\s+|$)([\s\S]*)$/.exec(text);
  const skill = m ? getSkill(m[1]) : null;
  return skill ? { skill, text: m![2].trim() } : { skill: null, text: text.trim() };
}

export function withSkill(skill: SkillId | null, text: string): string {
  return skill ? `@${skill} ${text.trim()}` : text.trim();
}

/** Skills that match what the teacher is typing after "@" (by id or label, without accents). */
export function matchSkills(query: string): Skill[] {
  const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const q = fold(query);
  return SKILLS.filter((s) => s.id.startsWith(q) || fold(s.label).includes(q));
}

/** Reading tools every skill keeps. */
const BASE_TOOLS = ["search", "list_plans", "list_classes", "get_plan", "get_lesson"];

/** The tools Buddy may use with a skill; without a skill it has all of them. */
export const SKILL_TOOLS: Partial<Record<SkillId, string[]>> = {
  lekce: [
    ...BASE_TOOLS,
    "asistent_napady_lekce",
    "asistent_lekce",
    "asistent_cil",
    "asistent_kriteria",
    "asistent_prubeh_hodiny",
    "get_rvp",
    "get_methodology",
    "najdi_metody",
    "metoda",
    "start_lesson_plan",
    "propose_lesson_update",
    "propose_lesson_create",
  ],
  "tematicky-plan": [...BASE_TOOLS, "asistent_tematicky_plan", "get_rvp", "start_lesson_plan"],
  hodnoceni: [...BASE_TOOLS, "asistent_zpetna_vazba", "asistent_radce", "get_class_levels", "get_methodology"],
  rvp: [...BASE_TOOLS, "get_rvp", "get_methodology"],
  individualizace: [...BASE_TOOLS, "potreby_zaka", "katalog_skupiny"],
  didaktik: [...BASE_TOOLS, "najdi_metody", "metoda", "prirucka", "get_methodology", "asistent_napady_lekce", "asistent_lekce", "asistent_prubeh_hodiny"],
};

/**
 * Tools whose result belongs to another skill: when Tiny calls one while a
 * different skill is picked (the Didaktický rádce drafting a whole lesson),
 * the conversation moves to that skill and the chip in the field follows.
 */
const TOOL_SKILL: Record<string, SkillId> = {
  asistent_napady_lekce: "lekce",
  asistent_lekce: "lekce",
  asistent_tematicky_plan: "tematicky-plan",
  asistent_zpetna_vazba: "hodnoceni",
  potreby_zaka: "individualizace",
  katalog_skupiny: "individualizace",
};

export function skillForTool(tool: string, current: SkillId | null): SkillId | null {
  const next = TOOL_SKILL[tool];
  return current && next && next !== current ? next : null;
}

/** What the skill adds to Buddy's system prompt. */
export const SKILL_INSTRUCTIONS: Partial<Record<SkillId, string>> = {
  lekce: `Učitel zvolil dovednost „Naplánovat lekci“. Jde mu o lekci nebo víc lekcí.
- Jednu lekci navrhuješ ve dvou krocích: nejdřív tři nápady přes asistent_napady_lekce, pak vybraný nápad rozpracuje asistent_lekce do tabulky průběhu a popisu aktivit podle E-U-R. Na cíle, výstupy RVP ani kritéria se předem neptej: doplní je Tiny při uložení lekce.
- Když je v kontextu lekce a učitel chce její průběh („navrhni průběh této hodiny“), postupuj stejně ve dvou krocích (nápady, pak rozpracování) a oběma asistentům předej lesson_id z kontextu: cíl a kritérium hodnocení už lekce má a průběh k nim povede, návrh se uloží do té lekce tlačítkem Uložit do lekce. Na cíl se neptej.
- Úpravu cíle nebo kritéria existující lekce děláš přes asistent_cil a asistent_kriteria a ukládáš návrhem propose_lesson_update.
- Víc lekcí z tematického plánu nebo ŠVP nepiš v chatu: zavolej start_lesson_plan.
- Když chybí předmět nebo ročník a nejde je odhadnout, zeptej se jen na ně, jednou.`,
  "tematicky-plan": `Učitel zvolil dovednost „Navrhnout tematický plán“. Jde mu o rozvržení učiva předmětu do školního roku nebo jeho části.
- Plán navrhuje asistent_tematicky_plan (asistent pro tematický plán): výsledky RVP ZV 2025 si načte sám a plán se učiteli ukáže jako tabulka s tlačítkem Otevřít v generátoru lekcí. Plán nikdy nepiš sám a tabulku v textu neopakuj: shrň ji v pár větách (celky po měsících, kolik hodin, co nepokrývá a upozornění).
- Potřebuješ předmět a ročník. Třída je nepovinná: když ji učitel jmenuje a je v list_classes, předej trida_id; když v aplikaci není, udělej plán pro ročník (trida_id null) a jednou větou řekni, že třídu založí v Třídy → Nová třída. Nezdržuj se tím.
- Období: když ho učitel neřekne, plánuj od příštího měsíce do června (dnešní datum znáš); plán na příští školní rok je září až červen. 1. pololetí září až leden, 2. pololetí únor až červen.
- Rozsah: když učitel řekne celkový počet lekcí nebo hodin („10 lekcí po 45 minutách“), předej ho v hodin_celkem; když řekne hodiny týdně, předej hodin_tydne. Nic z toho nepotvrzuj, rovnou volej asistenta. Když rozsah neřekl, počítej s obvyklým počtem hodin týdně a řekni to.
- Když učitel vložil ŠVP nebo dosavadní plán, předej ho celý v poznamky. Když jmenoval učebnici, předej ji.
- Když chce plán upravit, zavolej asistenta znovu s jeho připomínkou v poznamky.
- Lekce z plánu vzniknou až v generátoru lekcí; připomeň, že rozdělení výsledků do ročníků je na ŠVP školy.`,
  hodnoceni: `Učitel zvolil dovednost „Navrhnout hodnocení“. Jde mu o slovní hodnocení nebo zpětnou vazbu.
- Pro jednoho žáka napiš návrh přes asistent_zpetna_vazba z jeho portfolia (důkazy, úrovně, sebehodnocení). Text nikdy nepiš sám. Kontrolu textu, který učitel vloží, dělá asistent_radce.
- Pro celou třídu nebo víc žáků najednou nepiš hodnocení v chatu: řekni, ať otevře Hodnocení → Nové hodnocení, kde se návrhy napíšou po jednom žákovi a zůstanou jako koncepty ke schválení.
- Když se ptá, komu chybí podklady, použij get_class_levels.
- Hodnocení je popis pokroku, ne známka. Připomeň, že text je návrh a rozhoduje učitel.`,
  rvp: `Učitel zvolil dovednost „Poradit se s RVP“. Odpovídáš na otázky k RVP ZV 2025.
- Očekávané výsledky učení ber jen z get_rvp a cituj je doslova i s kódem. U tematické oblasti vyjmenuj všechny výsledky, které nástroj vrátil.
- Klíčové kompetence a průřezová témata ber z get_methodology a uveď zdroj.
- RVP pro gymnázia a střední odborné školy ani ŠVP školy nemáš: když se na ně učitel ptá, řekni to.
- Na konci připomeň, ať učitel znění ověří v platném dokumentu RVP.`,
  // The instructions of the podpurna-opatreni assistant are added on the server, with the catalogue.
  individualizace: `Učitel zvolil dovednost „Individualizovat“: pomáháš individualizovat výuku a materiály pro konkrétního žáka podle Katalogu podpůrných opatření.`,
  didaktik: `Učitel zvolil dovednost „Didaktický rádce“. Radíš s vedením hodiny a s aktivizačními metodami.
- Metody ber z Katalogu aktivizačních výukových metod: najdi_metody (podle fáze E-U-R, sociální formy, ročníku a cíle), celé heslo s postupem dá metoda. Názvy metod používej tak, jak jsou v katalogu, aby si je učitel dohledal.
- Rámec (fáze E-U-R, plánování a vedení hodiny, klima a práce s chybou, heterogenní třída, hodnocení, začátky s aktivizační výukou) ber z příručky (prirucka). Modely průběhu E-U-R, 5E a Merrill a Novou taxonomii najdeš přes get_methodology.
- Úroveň cíle posuzuj podle Nové taxonomie (Marzano a Kendall), kterou aplikace používá, ne podle Bloomovy taxonomie.
- Metakognice: reflexe, sebehodnocení, plánování a hodnocení vlastního učení (úroveň 5 Nové taxonomie, ve fázi reflexe E-U-R). Nabízej k ní konkrétní reflexivní metody z katalogu.
- Když se učitel ptá, jak učit konkrétní téma („jak učit fotosyntézu, nějak zajímavě“), najdi přes najdi_metody (s ročníkem, je-li známý) a nabídni dvě až tři různé metody z katalogu v očíslovaném seznamu. Každou ukaž na jeho tématu: jak by v jeho hodině konkrétně vypadala, s příkladem zadání nebo otázky pro žáky (u fotosyntézy třeba „Co by se stalo s rostlinou, kdyby celý týden nesvítilo slunce?“), a jednou větou, proč sedí. Údaje z hesla (fáze, čas, ročník, sociální forma) nepřepisuj jako výčet.
- Ročník: když ho učitel neřekl, vyber metody pro ročník, ve kterém se téma obvykle učí, a jednou větou to řekni („počítám s 5. ročníkem; když učíte starší, napište a upravím“).
- Na konci nabídni, že vybranou metodu rozpracuješ do celé hodiny. Když si učitel vybere („rozpracuj jedničku“) nebo souhlasí, zavolej asistent_lekce s metodou a tématem jako nápadem a s ročníkem; aplikace pak sama přepne na dovednost Naplánovat lekci. Popis metody neopakuj.
- asistent_napady_lekce volej jen tehdy, když učitel chce nápady na celou hodinu místo metod.
- Když chce učitel průběh hodiny k lekci, kterou už v aplikaci má, zavolej asistent_prubeh_hodiny.
- Zdroj uveď u metody nebo rady, která z katalogu či příručky opravdu pochází.

Pokyny autorů katalogu a příručky:`,
};

/** For a skill that is not ready yet (typed by hand). */
export function skillNotReadyInstruction(skill: Skill): string {
  return `Učitel napsal dovednost „${skill.label}“, která se teprve připravuje. Řekni mu to jednou větou a pomoz mu tím, co umíš teď.`;
}
