/**
 * The New Taxonomy (Marzano & Kendall) as the app shows it: names of levels,
 * processes and dimensions for the codes the goal stores (the Key's YAML
 * names, metodologie/data/Klic_cile_Nova_taxonomie.md).
 */

export const MK_LEVEL_LABELS: Record<number, string> = {
  1: "Vybavování",
  2: "Porozumění",
  3: "Analýza",
  4: "Použití znalostí",
  5: "Metakognice",
  6: "Já-systém",
};

/** What each level asks of the pupil, for the chip's help. */
export const MK_LEVEL_HELP: Record<number, string> = {
  1: "Žák si znalost vybaví v podobě, v jaké se ji naučil: pozná správné tvrzení, sám ho zformuluje nebo provede naučený postup.",
  2: "Žák si znalost uspořádá do celku, odliší podstatné od nepodstatného a jádro vyjádří vlastními slovy nebo znázorní.",
  3: "Žák z toho, co ví, vyvozuje něco nového: porovnává, třídí, hledá chyby, zobecňuje a domýšlí důsledky.",
  4: "Žák použije, co ví a umí, ke splnění konkrétního úkolu: rozhoduje se, řeší problém, ověřuje hypotézu nebo zkoumá ze zdrojů.",
  5: "Žák řídí vlastní učení: stanoví si cíl a plán a sleduje, zda má potřebné znalosti a dovednosti.",
  6: "Žák zkoumá, co ho k učení vede nebo od něj odrazuje. Hodnotí se promyšlenost úvahy, ne míra motivace.",
};

export const MK_PROCESS_LABELS: Record<string, string> = {
  rozpoznani: "rozpoznání",
  vybaveni: "vybavení",
  provedeni: "provedení",
  integrace: "integrace",
  symbolizace: "symbolizace",
  porovnavani: "porovnávání",
  trideni: "třídění",
  "analyza-chyb": "analýza chyb",
  zobecnovani: "zobecňování",
  specifikace: "specifikace",
  rozhodovani: "rozhodování",
  "reseni-problemu": "řešení problému",
  experimentovani: "experimentování",
  zkoumani: "zkoumání",
  "stanoveni-cilu": "stanovení cílů",
  "sledovani-prubehu": "sledování průběhu",
  "sledovani-jasnosti": "sledování jasnosti",
  "sledovani-presnosti": "sledování přesnosti",
  dulezitost: "důležitost",
  "vlastni-ucinnost": "vlastní účinnost",
  "emocni-reakce": "emoční reakce",
  motivace: "motivace",
};

export const MK_DIMENSION_LABELS: Record<string, string> = {
  "deklarativni-znalosti": "deklarativní znalosti",
  "myslenkove-postupy": "myšlenkové postupy",
  "psychomotoricke-dovednosti": "psychomotorické dovednosti",
};

export interface GoalTaxonomy {
  level: number | null;
  process: string | null;
  dimension: string | null;
}

/** "Úroveň 3 · porovnávání · deklarativní znalosti", or null without a level. */
export function taxonomyLabel(t: GoalTaxonomy | null | undefined): string | null {
  if (!t?.level || !MK_LEVEL_LABELS[t.level]) return null;
  return [
    `Úroveň ${t.level}`,
    t.process ? MK_PROCESS_LABELS[t.process] ?? t.process : null,
    t.dimension ? MK_DIMENSION_LABELS[t.dimension] ?? t.dimension : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The goal fields assistant 01 returns, as stored on educational_goals. */
export interface GoalDetails {
  mk_level: number | null;
  mk_process: string | null;
  mk_dimension: string | null;
  learning_contexts: string[];
  success_criterion: string;
  competences: { code?: string; name: string; evidence: string }[];
}

export const EMPTY_GOAL_DETAILS: GoalDetails = {
  mk_level: null,
  mk_process: null,
  mk_dimension: null,
  learning_contexts: [],
  success_criterion: "",
  competences: [],
};

/** A variant from formulate-goal as the columns to store. */
export function detailsFromVariant(v: {
  level?: number | null;
  process?: string | null;
  dimension?: string | null;
  contexts?: string[];
  success_criterion?: string;
  competences?: { name: string; evidence: string }[];
}): GoalDetails {
  return {
    mk_level: v.level ?? null,
    mk_process: v.process ?? null,
    mk_dimension: v.dimension ?? null,
    learning_contexts: v.contexts ?? [],
    success_criterion: v.success_criterion ?? "",
    competences: v.competences ?? [],
  };
}
