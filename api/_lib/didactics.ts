import { knowledge } from "./knowledge.js";

/**
 * Didaktický rádce (skill @didaktik): the Katalog aktivizačních metod and the
 * Příručka aktivizační výuky by AI dětem (metodologie/data/didaktika/), read
 * into method cards and handbook sections the tools hand to Buddy.
 */

const CATALOG = "data/didaktika/katalog-aktivizacnich-metod.md";
const HANDBOOK = "data/didaktika/prirucka-aktivizacni-vyuky.md";

export const CATALOG_SOURCE = "Katalog aktivizačních výukových metod (AI dětem)";
export const HANDBOOK_SOURCE = "Příručka aktivizační výuky a vedení hodiny (AI dětem)";

export interface MethodCard {
  name: string;
  category: string;
  /** "Co to je". */
  what: string;
  phase: string;
  form: string;
  time: string;
  age: string;
  develops: string;
  /** The whole entry, as in the catalogue. */
  text: string;
}

export type EurPhase = "E" | "U" | "R";

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

function field(text: string, label: string): string {
  const m = new RegExp(`\\*\\*${label}:\\*\\*\\s*([^\\n]*(?:\\n(?!\\*\\*|\\n)[^\\n]*)*)`).exec(text);
  return m ? m[1].replace(/\s+/g, " ").trim() : "";
}

let cards: MethodCard[] | null = null;

/** Every method of the catalogue: entries are the "## " headings under the numbered "# N." categories. */
export function methodCards(): MethodCard[] {
  if (cards) return cards;
  const out: MethodCard[] = [];
  let category = "";
  for (const chunk of knowledge(CATALOG).split(/\n(?=#{1,2} )/)) {
    const heading = /^(#{1,2}) (.+)/.exec(chunk);
    if (!heading) continue;
    if (heading[1] === "#") {
      category = /^\d+\./.test(heading[2]) ? heading[2].replace(/^\d+\.\s*/, "") : "";
      continue;
    }
    if (!category) continue;
    const text = chunk.replace(/\n-{3,}\s*$/, "").trim();
    out.push({
      name: heading[2].trim(),
      category,
      what: field(text, "Co to je"),
      phase: field(text, "Fáze E-U-R"),
      form: field(text, "Sociální forma"),
      time: field(text, "Čas"),
      age: field(text, "Věk"),
      develops: field(text, "Co rozvíjí"),
      text,
    });
  }
  cards = out;
  return out;
}

const PHASE_WORDS: Record<EurPhase, string[]> = { E: ["evokac"], U: ["uvedomen"], R: ["reflex"] };
const FORM_WORDS: Record<string, string[]> = {
  individualni: ["jednotliv", "individu"],
  dvojice: ["dvojic", "pary", "par "],
  skupina: ["skupin", "tym"],
  trida: ["trid"],
  pohyb: ["pohyb", "rotac", "mobilit", "venku", "teren"],
};

/** The lowest grade a method's "Věk" names ("Od 3. ročníku ZŠ…", "1. stupeň", "SŠ"), or null. */
export function minGrade(age: string): number | null {
  const a = fold(age);
  // "Od 1. stupně ZŠ (jednoduchá pozorování), plně od 5. ročníku" starts at the 1st grade.
  if (/od 1\.\s*stup/.test(a)) return 1;
  const n = /od\s*(\d{1,2})\.\s*(?:roc|tr)/.exec(a) ?? /(\d{1,2})\.\s*roc/.exec(a);
  if (n) return Number(n[1]);
  if (/1\.\s*stup|od 1\. tr|mateřsk|materske|kazdy vek|vsechny|libovol/.test(a)) return 1;
  if (/2\.\s*stup/.test(a)) return 6;
  if (/\bss\b|stredn/.test(a)) return 10;
  return null;
}

export interface MethodQuery {
  phase?: EurPhase | null;
  form?: keyof typeof FORM_WORDS | null;
  /** The pupils' grade (1–13); methods recommended only from a higher grade drop out. */
  grade?: number | null;
  /** Free words: a goal, a competence, a situation ("tiší žáci", "porovnávání"). */
  query?: string | null;
}

/** Methods that fit the phase, social form and age; words in `query` rank them. */
export function findMethods(q: MethodQuery, limit = 12): MethodCard[] {
  const words = fold(q.query ?? "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 4)
    .map((w) => w.slice(0, 6));
  return methodCards()
    .filter((m) => !q.phase || PHASE_WORDS[q.phase].some((w) => fold(m.phase).includes(w)))
    .filter((m) => !q.form || FORM_WORDS[q.form].some((w) => fold(m.form).includes(w)))
    .filter((m) => {
      if (!q.grade) return true;
      const from = minGrade(m.age);
      return from === null || from <= q.grade;
    })
    .map((m) => {
      const hay = fold(m.text);
      return { m, score: words.filter((w) => hay.includes(w)).length };
    })
    .filter((r) => words.length === 0 || r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((r) => r.m);
}

/** One method by name ("Skládačka", "jigsaw", "think pair share"). */
export function findMethod(name: string): MethodCard | null {
  const q = fold(name).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  if (!q) return null;
  const all = methodCards();
  const norm = (s: string) => fold(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return (
    all.find((m) => norm(m.name) === q) ??
    all.find((m) => norm(m.name).startsWith(q) || norm(m.name).includes(` ${q}`) || norm(m.name).includes(`(${q}`)) ??
    all.find((m) => norm(m.name).includes(q)) ??
    all.find((m) => q.split(" ").every((w) => norm(m.name).includes(w))) ??
    null
  );
}

/** A short line per method for choosing; the whole entry comes from `findMethod`. */
export function methodSummary(m: MethodCard) {
  return { nazev: m.name, kategorie: m.category, co_to_je: m.what, faze: m.phase, forma: m.form, cas: m.time, vek: m.age, rozviji: m.develops };
}

// ─── Handbook ────────────────────────────────────────────────────────────────

export interface HandbookSection {
  title: string;
  text: string;
}

let sections: HandbookSection[] | null = null;

/** The handbook in "## " sections (with their "### " parts), each under its part. */
export function handbookSections(): HandbookSection[] {
  if (sections) return sections;
  const out: HandbookSection[] = [];
  let part = "";
  for (const chunk of knowledge(HANDBOOK).split(/\n(?=#{1,2} )/)) {
    const heading = /^(#{1,2}) (.+)/.exec(chunk);
    if (!heading) continue;
    if (heading[1] === "#") {
      part = heading[2].trim();
      // The closing note for the assistant is a section of its own.
      if (!/^Část/.test(part)) out.push({ title: part, text: chunk.trim() });
      continue;
    }
    out.push({ title: `${part} › ${heading[2].trim()}`, text: chunk.replace(/\n-{3,}\s*$/, "").trim() });
  }
  sections = out;
  return out;
}

/** The handbook's sections that share the most word stems with the topic. */
export function handbookFor(topic: string, limit = 3): HandbookSection[] {
  const words = fold(topic)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 4)
    .map((w) => w.slice(0, 6));
  if (words.length === 0) return [];
  return handbookSections()
    .map((s) => {
      const hay = fold(s.text);
      const title = fold(s.title);
      return { s, score: words.filter((w) => hay.includes(w)).length + 2 * words.filter((w) => title.includes(w)).length };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((r) => ({ title: r.s.title, text: r.s.text.slice(0, 6000) }));
}

/** Headings of the handbook, for Buddy's instructions. */
export function handbookContents(): string {
  return handbookSections()
    .map((s) => s.title)
    .join("; ");
}

/** How the authors want an assistant to use the two documents, word for word. */
export function didacticsGuidance(): string {
  const catalog = knowledge(CATALOG);
  const handbook = knowledge(HANDBOOK);
  const section = (text: string, title: string) => {
    const start = text.indexOf(title);
    if (start < 0) return "";
    const rest = text.slice(start);
    const end = rest.slice(title.length).search(/\n#{1,2} /);
    return (end < 0 ? rest : rest.slice(0, title.length + end)).replace(/\n-{3,}\s*$/, "").trim();
  };
  return [
    section(catalog, "## Jak má AI asistent katalog používat"),
    section(catalog, "# Doporučení pro AI asistenta při kombinování metod"),
    section(handbook, "## Jak má AI asistent příručku používat"),
    section(handbook, "# Závěrečná poznámka pro AI asistenta"),
  ]
    .filter(Boolean)
    .join("\n\n");
}
