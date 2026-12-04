/**
 * Sample inputs taken from metodologie/ (the assistants' examples and the sample
 * evaluation in data/Jak_psat_slovni_hodnoceni_Kratochvilova.md). Used by the unit tests and
 * by the live check against the model (methodology.live.test.ts).
 */
/** Assistant 01, "Příklad": přírodopis, 6. ročník, fotosyntéza. */
export const SAMPLE_GOAL_INPUT = {
  subject: "Přírodopis",
  grade: "6. ročník",
  rvpOutcome: "",
  context: "Fotosyntéza: co rostlina potřebuje a co při ní vzniká",
  competences: "k učení",
};

/** Assistant 02, "Příklad": zeměpis, 7. ročník, Afrika. */
export const SAMPLE_CRITERIA_INPUT = {
  goal: "Žák porovná přírodní podmínky dvou oblastí Afriky podle jejich vlivu na život lidí.",
  grade: "7. ročník",
  subject: "Zeměpis",
  notes: "",
  svpNeeds: [] as string[],
  level: 3,
  process: "porovnavani",
  dimension: "deklarativni-znalosti",
};

/** Assistant 03, examples: měkké hlásky, 1. ročník. */
export const SAMPLE_GRADATION_INPUT = {
  goal: "Žák rozpozná ve slyšeném slově měkké hlásky Ď, Ť, Ň.",
  grade: "1. ročník",
  subject: "Český jazyk",
  notes: "",
  svpNeeds: [] as string[],
  level: 1,
  process: "rozpoznani",
  dimension: "deklarativni-znalosti",
};

/** From data/Jak_psat_slovni_hodnoceni_Kratochvilova.md, "Ukázka slovního hodnocení". */
export const SAMPLE_GOOD_EVALUATION =
  "Tvé písmo se stále vyvíjí. Píšeš pohotověji a přitom častěji se správným sklonem i velikostí písma. Už většinou píšeš bezchybně slova s i/y po měkkých a tvrdých souhláskách, slova s ě a vlastní jména. U psaní slov, které na konci jinak slyšíme a jinak píšeme, potřebuješ ještě více času k bezchybnému psaní. Čteš plynule. Bezchybně přepisuješ i delší text.";

/** Assistant 05, "Ukázka" (2. třída): breaks the rules the Rádce checks for. */
export const SAMPLE_FLAWED_EVALUATION =
  "Milá A., jsi moc šikovná holčička a mám radost, jak krásně čteš. V matematice umíš sčítat do 20, ale odčítání jsi ještě nezvládla. Věřím, že se příště budeš víc snažit.";
