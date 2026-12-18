import { parse as parseYaml } from "yaml";
import { MAPA_SNAPSHOT } from "../_data/mapa/snapshot.generated.js";

/**
 * The knowledge/concept map (Mapa znalostí, zadání v3 kap. 5.4) and the RVP
 * data it is built on, read the same way the live map app reads them
 * (knowledge-map/app/js/map.js + km-store.js):
 *
 * - the base is `<MAPA_BASE_URL><Subject>/knowledge-map.yaml`;
 * - on top of it goes the editors' overlay from the map's Supabase
 *   (`km_concept_overrides`, `km_concepts_new`, `km_microkoncepty`), merged
 *   like `mergeOverlay` in map.js;
 * - RVP from `<MAPA_BASE_URL>rvp/index.json` and the detail files
 *   (`kk.json`, `pt.json`, `zg.json`, `obory/<OBOR>.json`).
 *
 * Everything is cached in memory for 15 minutes. When anything fails the
 * snapshot in `api/_data/mapa/snapshot.generated.ts` (`npm run sync:mapa`)
 * is used instead. None of this goes to the browser whole: endpoints pick
 * the few concepts or outcomes they need.
 */

// Defaults are the public values of the map app (km-store.js). The Supabase key
// is a publishable key that the map ships to every browser, so it is fine here.
const DEFAULT_BASE_URL = "https://knowledge-map-glitch.vercel.app/data/";
const DEFAULT_SUPABASE_URL = "https://pfpqwxqayuvihnqnuyvv.supabase.co";
const DEFAULT_SUPABASE_KEY = "sb_publishable_xUSlFUWpapqMCW--b6LDsQ_P0HCKsg6";

export const MAPA_TTL_MS = 15 * 60 * 1000;
/** After a failure the snapshot is served this long before the live map is tried again. */
const RETRY_MS = 2 * 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;

export function mapaConfig() {
  return {
    baseUrl: (process.env.MAPA_BASE_URL || DEFAULT_BASE_URL).replace(/\/?$/, "/"),
    supabaseUrl: (process.env.MAPA_SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/$/, ""),
    supabaseKey: process.env.MAPA_SUPABASE_KEY || DEFAULT_SUPABASE_KEY,
  };
}

// ─── Types ───────────────────────────────────────────────────────────────────

export const MAP_SUBJECTS = ["Matematika", "Informatika"] as const;
export type MapSubject = (typeof MAP_SUBJECTS)[number];

export interface MapGoal {
  /** u1–u6 of the New Taxonomy; null for the old flat `cile`. */
  level: number | null;
  /** informace | postupy | psychomotorika; null for the old flat `cile`. */
  dimension: string | null;
  text: string;
  process?: string;
  contexts?: string[];
  criterion?: string;
}

export interface MapConcept {
  id: string;
  nazev: string;
  /** Theme id and its name. */
  tema: string;
  temaNazev: string;
  podoblast: string | null;
  vrstva: "core" | "navazujici";
  nadrazeny: string | null;
  /** null = not stated, taught at both stages. */
  stupne: { zs1: boolean; zs2: boolean } | null;
  popis: string;
  rvp: { kod: string; vystup: string }[];
  /** Ready goals and criteria by rings (`marzano`) and the old flat `cile`/`kriteria`. */
  goals: MapGoal[];
  miskoncepce: string[];
  stav: string;
  mikrokoncepty: { id: string; nazev: string }[];
}

export interface SubjectMap {
  subject: MapSubject;
  source: "live" | "snapshot";
  concepts: MapConcept[];
}

interface RawOverlay {
  overrides: { concept_id: string; patch: Record<string, unknown> | null }[];
  news: { id: string; data: Record<string, unknown> | null }[];
  micros: { id: string; parent_id: string; data: Record<string, unknown> | null; ord: number }[];
}

type Raw = Record<string, unknown>;

// ─── Fetching ────────────────────────────────────────────────────────────────

async function fetchText(url: string, headers?: Record<string, string>): Promise<string> {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.text();
}

/** The overlay exactly as `loadOverlay` in km-store.js reads it. */
async function fetchOverlay(): Promise<RawOverlay> {
  const { supabaseUrl, supabaseKey } = mapaConfig();
  const head = { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` };
  const get = async (path: string) => JSON.parse(await fetchText(`${supabaseUrl}/rest/v1/${path}`, head));
  const [overrides, news, micros] = await Promise.all([
    get("km_concept_overrides?select=concept_id,patch"),
    get("km_concepts_new?select=id,data"),
    get("km_microkoncepty?select=id,parent_id,data,ord&order=ord.asc"),
  ]);
  return { overrides: overrides ?? [], news: news ?? [], micros: micros ?? [] };
}

interface Cached<T> {
  at: number;
  ttl: number;
  value: Promise<T>;
}

const cache = new Map<string, Cached<unknown>>();

/** `live()` cached for 15 minutes; on failure `fallback()`, cached briefly. */
function cached<T>(key: string, live: () => Promise<T>, fallback: (e: unknown) => T): Promise<T> {
  const hit = cache.get(key) as Cached<T> | undefined;
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value;
  const entry: Cached<T> = { at: Date.now(), ttl: MAPA_TTL_MS, value: null as unknown as Promise<T> };
  entry.value = live().catch((e) => {
    console.warn(`mapa: ${key} not available, using the snapshot:`, e instanceof Error ? e.message : e);
    entry.ttl = RETRY_MS;
    return fallback(e);
  });
  cache.set(key, entry);
  return entry.value;
}

/** For tests. */
export function resetMapaCache(): void {
  cache.clear();
}

// ─── Concepts ────────────────────────────────────────────────────────────────

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim());
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** A goal or criterion is a string (old data) or an object with `text`. */
function textOf(v: unknown): string {
  if (typeof v === "string") return v.trim();
  if (v && typeof v === "object") {
    const o = v as Raw;
    return str(o.text ?? o.popis ?? o.nazev ?? o.znění ?? o.zneni);
  }
  return "";
}

function goalsOf(c: Raw): MapGoal[] {
  const goals: MapGoal[] = [];
  const rings = c.marzano && typeof c.marzano === "object" ? (c.marzano as Raw) : {};
  for (const ring of Object.keys(rings).sort()) {
    const level = Number(ring.replace(/\D/g, "")) || null;
    const dims = rings[ring] && typeof rings[ring] === "object" ? (rings[ring] as Raw) : {};
    for (const dimension of Object.keys(dims)) {
      const d = (dims[dimension] ?? {}) as Raw;
      const criteria = arr(d.kriteria).map(textOf);
      arr(d.cile).forEach((g, i) => {
        const text = textOf(g);
        if (!text) return;
        const o = g && typeof g === "object" ? (g as Raw) : {};
        goals.push({
          level,
          dimension,
          text,
          ...(str(o.proces) ? { process: str(o.proces) } : {}),
          ...(arr(o.kontext_uceni).length ? { contexts: arr(o.kontext_uceni).map(str).filter(Boolean) } : {}),
          ...(criteria[i] ? { criterion: criteria[i] } : {}),
        });
      });
    }
  }
  const flatCriteria = arr(c.kriteria).map(textOf);
  arr(c.cile).forEach((g, i) => {
    const text = textOf(g);
    if (text) goals.push({ level: null, dimension: null, text, ...(flatCriteria[i] ? { criterion: flatCriteria[i] } : {}) });
  });
  return goals;
}

function normalizeConcept(c: Raw, temaNames: Map<string, string>): MapConcept {
  const st = c.stupne && typeof c.stupne === "object" ? (c.stupne as Raw) : null;
  const tema = str(c.tema);
  return {
    id: str(c.id),
    nazev: str(c.nazev) || str(c.id),
    tema,
    temaNazev: temaNames.get(tema) ?? "",
    podoblast: str(c.podoblast) || null,
    vrstva: c.vrstva === "core" ? "core" : "navazujici",
    nadrazeny: str(c.nadrazeny) || null,
    stupne: st ? { zs1: !!st.zs1, zs2: !!st.zs2 } : null,
    popis: str(c.popis),
    rvp: arr(c.rvp)
      .map((r) => (r && typeof r === "object" ? { kod: str((r as Raw).kod), vystup: str((r as Raw).vystup) } : null))
      .filter((r): r is { kod: string; vystup: string } => !!r?.kod),
    goals: goalsOf(c),
    miskoncepce: arr(c.miskoncepce).map(textOf).filter(Boolean),
    stav: str(c.stav) || "draft",
    mikrokoncepty: arr(c._micros).map((m) => ({ id: str((m as Raw).id), nazev: str((m as Raw).nazev) || str((m as Raw).id) })),
  };
}

/**
 * Base map + overlay, like `mergeOverlay` in map.js: patches are assigned over
 * the concept's fields, new concepts join only when their theme exists in this
 * subject (and their id is free), microconcepts hang on their parent. The
 * `ovu:<code>` overrides concern the RVP analysis and match no concept.
 */
export function mergeMap(data: Raw, overlay: RawOverlay | null): MapConcept[] {
  const temata = arr(data.temata) as Raw[];
  const temaNames = new Map(temata.map((t) => [str(t.id), str(t.nazev)]));
  const concepts = (arr(data.concepts) as Raw[]).filter((c) => c && c.id).map((c) => ({ ...c }));
  if (overlay) {
    const overrides = new Map<string, Raw>();
    for (const r of overlay.overrides ?? []) overrides.set(r.concept_id, r.patch ?? {});
    for (const c of concepts) {
      const patch = overrides.get(str(c.id));
      if (patch) Object.assign(c, patch);
    }
    const have = new Set(concepts.map((c) => str(c.id)));
    for (const r of overlay.news ?? []) {
      const n = (r.data ?? {}) as Raw;
      if (n.id && !have.has(str(n.id)) && temaNames.has(str(n.tema))) {
        concepts.push({ ...n });
        have.add(str(n.id));
      }
    }
    const byId = new Map(concepts.map((c) => [str(c.id), c]));
    const micros = [...(overlay.micros ?? [])].sort((a, b) => (a.ord ?? 0) - (b.ord ?? 0));
    for (const m of micros) {
      const parent = byId.get(m.parent_id);
      if (parent) ((parent._micros ??= []) as Raw[]).push({ ...(m.data ?? {}), id: m.id });
    }
  }
  return concepts.map((c) => normalizeConcept(c, temaNames));
}

let snapshotOverlay: RawOverlay | null = null;
function snapshotSubject(subject: MapSubject): MapConcept[] {
  snapshotOverlay ??= JSON.parse(MAPA_SNAPSHOT.overlay) as RawOverlay;
  return mergeMap(JSON.parse(MAPA_SNAPSHOT.subjects[subject]), snapshotOverlay);
}

/** Merged concepts of one subject (YAML + overlay), cached 15 minutes; snapshot on failure. */
export function loadSubjectMap(subject: MapSubject): Promise<SubjectMap> {
  return cached<SubjectMap>(
    `map:${subject}`,
    async () => {
      const [yamlText, overlay] = await Promise.all([
        fetchText(`${mapaConfig().baseUrl}${subject}/knowledge-map.yaml`),
        cached<RawOverlay>("overlay", fetchOverlay, () => {
          throw new Error("overlay unavailable");
        }),
      ]);
      const data = parseYaml(yamlText) as Raw;
      if (!data || !Array.isArray(data.concepts)) throw new Error("knowledge-map.yaml has no concepts");
      return { subject, source: "live", concepts: mergeMap(data, overlay) };
    },
    () => ({ subject, source: "snapshot", concepts: snapshotSubject(subject) }),
  );
}

/** Formativko's subject name → the map's subject, or null when the map has none. */
export function mapSubjectFor(subjectName: string | null | undefined): MapSubject | null {
  const s = fold(subjectName ?? "").trim();
  if (!s) return null;
  if (/\bmatemat/.test(s) || ["m", "mat", "matika"].includes(s)) return "Matematika";
  if (/\binformat/.test(s) || ["inf", "ict", "ikt", "it"].includes(s)) return "Informatika";
  return null;
}

// ─── Picking concepts ────────────────────────────────────────────────────────

/** Lowercase without diacritics. */
export function fold(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

const STOPWORDS = new Set(
  "pro jak jako jeho jeji jejich jsou nebo ktery ktera ktere kterou podle pri dnes ucim uci zak zaci zaku zakum umi dokaze sebe tak take tento tato toto mezi nad pod bez aby ale kdyz jsme jste byl byla bylo bude jsem jen uz ani pak tedy vice mene velmi lekce hodina hodiny".split(
    " ",
  ),
);

/** Accent-insensitive words of a text, without short and filler words. */
export function stems(text: string): Set<string> {
  const out = new Set<string>();
  for (const w of fold(text).split(/[^a-z0-9]+/)) {
    if (w.length < 3 || STOPWORDS.has(w)) continue;
    out.add(w);
  }
  return out;
}

/**
 * Two Czech word forms of one word, roughly: the same word, or a common start
 * of at least four letters that leaves at most two letters of the shorter word
 * ("zlomek" – "zlomků", "poměr" – "poměru", "sčítání" – "sčítat").
 */
export function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const n = Math.min(a.length, b.length);
  let cp = 0;
  while (cp < n && a[cp] === b[cp]) cp++;
  return cp >= 4 && cp >= n - 2;
}

function hasWord(words: Set<string>, q: string): boolean {
  if (words.has(q)) return true;
  for (const w of words) if (sameWord(w, q)) return true;
  return false;
}

/** "3. ročník", "3.A", "Prima" … → "zs1" | "zs2"; null when not recognised. */
export function stageOf(grade: string | null | undefined): "zs1" | "zs2" | null {
  const g = fold(grade ?? "");
  const m = g.match(/(\d{1,2})/);
  if (m) {
    const n = Number(m[1]);
    if (n >= 1 && n <= 5) return "zs1";
    if (n >= 6 && n <= 9) return "zs2";
    return null;
  }
  if (/\b(prima|sekunda|tercie|kvarta)\b/.test(g)) return "zs2";
  return null;
}

function fitsStage(c: MapConcept, stage: "zs1" | "zs2" | null): boolean {
  if (!stage || !c.stupne) return true;
  return c.stupne[stage];
}

const conceptWords = new WeakMap<MapConcept, { name: Set<string>; rest: Set<string> }>();
function wordsOf(c: MapConcept) {
  let w = conceptWords.get(c);
  if (!w) {
    w = { name: stems(c.nazev), rest: stems(`${c.popis} ${c.rvp.map((r) => r.vystup).join(" ")}`) };
    conceptWords.set(c, w);
  }
  return w;
}

function textScore(c: MapConcept, query: Set<string>, foldedText: string): number {
  if (query.size === 0) return 0;
  const { name, rest } = wordsOf(c);
  let score = 0;
  for (const q of query) {
    if (hasWord(name, q)) score += 3;
    else if (hasWord(rest, q)) score += 1;
  }
  const fullName = fold(c.nazev);
  if (fullName.length > 3 && foldedText.includes(fullName)) score += 4;
  return score;
}

export interface PickOptions {
  /** Formativko subject name or the map subject. */
  subject: string;
  /** "3. ročník" or a class name ("6.B"). */
  grade?: string | null;
  rvpCodes?: string[];
  text: string;
  max?: number;
}

/** Minimum text score for a concept found by text alone (one word of the name, or three of the description). */
const MIN_TEXT_SCORE = 3;

/**
 * Pure ranking used by `pickConcepts`: concepts whose RVP outcome codes match
 * go first (ordered by the text), otherwise the best text matches. Only
 * concepts taught at the grade's stage. May return fewer than `max`, or none
 * when nothing is close.
 */
export function rankConcepts(concepts: MapConcept[], opts: Omit<PickOptions, "subject">): MapConcept[] {
  const max = Math.max(1, Math.min(opts.max ?? 3, 10));
  const stage = stageOf(opts.grade);
  const codes = new Set((opts.rvpCodes ?? []).map((c) => c.trim().toUpperCase()).filter(Boolean));
  const query = stems(opts.text ?? "");
  const foldedText = fold(opts.text ?? "");
  const pool = concepts.filter((c) => fitsStage(c, stage));

  const scored = pool.map((c) => ({
    c,
    codeHits: c.rvp.filter((r) => codes.has(r.kod.toUpperCase())).length,
    text: textScore(c, query, foldedText),
    rich: (c.goals.length ? 2 : 0) + (c.popis ? 1 : 0) + (c.vrstva === "core" ? 1 : 0),
  }));
  const byRank = (a: (typeof scored)[number], b: (typeof scored)[number]) =>
    b.text - a.text || b.codeHits - a.codeHits || b.rich - a.rich;

  const byCode = scored.filter((s) => s.codeHits > 0).sort(byRank);
  if (byCode.length) return byCode.slice(0, max).map((s) => s.c);
  return scored
    .filter((s) => s.text >= MIN_TEXT_SCORE)
    .sort(byRank)
    .slice(0, max)
    .map((s) => s.c);
}

/** 1–3 concepts of the map for a lesson (empty when the subject has no map or nothing fits). */
export async function pickConcepts(opts: PickOptions): Promise<MapConcept[]> {
  const subject = mapSubjectFor(opts.subject);
  if (!subject) return [];
  const { concepts } = await loadSubjectMap(subject);
  return rankConcepts(concepts, opts);
}

/** Concepts by id, in the order asked; unknown ids are skipped. */
export async function conceptsByIds(subject: string, ids: string[]): Promise<MapConcept[]> {
  const s = mapSubjectFor(subject);
  if (!s) return [];
  const { concepts } = await loadSubjectMap(s);
  const byId = new Map(concepts.map((c) => [c.id, c]));
  return ids.map((id) => byId.get(id)).filter((c): c is MapConcept => !!c);
}

const RING_NAMES: Record<number, string> = {
  1: "vybavování",
  2: "porozumění",
  3: "analýza",
  4: "využití znalostí",
  5: "metakognice",
  6: "systém já",
};
const DIMENSION_NAMES: Record<string, string> = {
  informace: "informace",
  postupy: "myšlenkové postupy",
  psychomotorika: "psychomotorické postupy",
};

/** A short Czech block about the concept, for a prompt. */
export function conceptForPrompt(c: MapConcept, opts: { maxGoals?: number } = {}): string {
  const lines = [`Koncept z mapy znalostí: ${c.nazev}${c.temaNazev ? ` (oblast ${c.temaNazev})` : ""}`];
  if (c.popis) lines.push(`Popis: ${c.popis}`);
  if (c.rvp.length) lines.push(`Výsledky učení RVP: ${c.rvp.map((r) => `${r.kod} ${r.vystup}`).join("; ")}`);
  const goals = c.goals.slice(0, opts.maxGoals ?? 8);
  if (goals.length) {
    lines.push("Hotové cíle a kritéria z mapy:");
    for (const g of goals) {
      const where =
        g.level != null
          ? `úroveň ${g.level} ${RING_NAMES[g.level] ?? ""}, ${DIMENSION_NAMES[g.dimension ?? ""] ?? g.dimension}`.trim()
          : "";
      lines.push(`- ${where ? `(${where}) ` : ""}${g.text}${g.criterion ? ` Kritérium: ${g.criterion}` : ""}`);
    }
  }
  if (c.miskoncepce.length) {
    lines.push("Časté miskoncepce žáků:");
    for (const m of c.miskoncepce.slice(0, 6)) lines.push(`- ${m}`);
  }
  return lines.join("\n");
}

// ─── RVP ─────────────────────────────────────────────────────────────────────

export type RvpKind = "obor" | "kk" | "zg" | "pt";

export interface RvpOutcome {
  code: string;
  text: string;
  kind: RvpKind;
  /** ZV3 | ZV5 | ZV9 */
  stage: string;
  /** Area (KKU, JJK, …), subject (MAT, INF) for `obor`, and the strand. */
  area: string;
  obor: string | null;
  strand: string | number | null;
}

export interface RvpCategory {
  code: string;
  name: string;
  parts: { code: string; name: string }[];
}

interface RvpIndex {
  oblasti: { kod: string; nazev: string; obory: { kod: string; nazev: string; okruhy?: { kod: number; nazev: string }[] }[] }[];
  kk: { kod: string; nazev: string; slozky?: { kod: string; nazev: string }[] }[];
  zg: { kod: string; nazev: string; slozky?: { kod: string; nazev: string }[] }[];
  pt: { kod: string; nazev: string; slozky?: { kod: string; nazev: string }[] }[];
  ovu: { kod: string; zneni: string; typ: RvpKind; oblast: string; obor?: string | null; okruh?: number | null; slozka?: string | null; ub: string }[];
}

export interface Rvp {
  source: "live" | "snapshot";
  outcome(code: string): RvpOutcome | null;
  outcomes(filter?: { kind?: RvpKind; obor?: string; stage?: string }): RvpOutcome[];
  categories(kind: "kk" | "zg" | "pt"): RvpCategory[];
  /** Subjects (obory) with their area, e.g. INF Informatika. */
  subjects(): { code: string; name: string; area: string }[];
  /** Thematic areas (okruhy / tematické oblasti) of a subject, e.g. 3 Informační systémy. */
  strands(obor: string): { number: number; name: string }[];
}

function buildRvp(index: RvpIndex, source: "live" | "snapshot"): Rvp {
  const all: RvpOutcome[] = (index.ovu ?? []).map((o) => ({
    code: o.kod,
    text: o.zneni,
    kind: o.typ,
    stage: o.ub,
    area: o.oblast,
    obor: o.obor ?? null,
    strand: o.okruh ?? o.slozka ?? null,
  }));
  const byCode = new Map(all.map((o) => [o.code, o]));
  return {
    source,
    outcome: (code) => byCode.get(code.trim().toUpperCase()) ?? null,
    outcomes: (f = {}) =>
      all.filter(
        (o) => (!f.kind || o.kind === f.kind) && (!f.obor || o.obor === f.obor) && (!f.stage || o.stage === f.stage),
      ),
    subjects: () => (index.oblasti ?? []).flatMap((a) => a.obory.map((o) => ({ code: o.kod, name: o.nazev, area: a.nazev }))),
    strands: (obor) =>
      (index.oblasti ?? [])
        .flatMap((a) => a.obory)
        .find((o) => o.kod === obor)
        ?.okruhy?.map((k) => ({ number: Number(k.kod), name: k.nazev })) ?? [],
    categories: (kind) =>
      (index[kind] ?? []).map((c) => ({
        code: c.kod,
        name: c.nazev,
        parts: (c.slozky ?? []).map((p) => ({ code: `${c.kod}-${p.kod}`, name: p.nazev })),
      })),
  };
}

/** RVP outcomes and categories (from `rvp/index.json`), cached; snapshot on failure. Server only. */
export function loadRvp(): Promise<Rvp> {
  return cached<Rvp>(
    "rvp",
    async () => buildRvp(JSON.parse(await fetchText(`${mapaConfig().baseUrl}rvp/index.json`)) as RvpIndex, "live"),
    () => buildRvp(JSON.parse(MAPA_SNAPSHOT.rvpIndex) as RvpIndex, "snapshot"),
  );
}

/** School subject names teachers use → the RVP ZV 2025 subject (obor) code. */
const SUBJECT_ALIASES: [RegExp, string][] = [
  [/\b(prvouk|vlastiv|prirodov|clovek a jeho svet)/, "CJS"],
  [/\b(cestin|cesky jazyk|cj\b|literat)/, "CJL"],
  [/\b(anglic|aj\b)/, "AJA"],
  [/\b(nemcin|nemec|francouz|spanel|rustin|dalsi cizi)/, "DCJ"],
  [/\b(matemat|matik)/, "MAT"],
  [/\b(informat|ict|ikt)/, "INF"],
  [/\b(dejepis)/, "DEJ"],
  [/\b(obcan|vychova k obcanstvi)/, "VKO"],
  [/\b(zemepis|geograf)/, "GEO"],
  [/\b(fyzik)/, "FYZ"],
  [/\b(chemi)/, "CHE"],
  [/\b(prirodopis|biologi)/, "PRI"],
  [/\b(vytvarn)/, "VFV"],
  [/\b(hudebn)/, "HTD"],
  [/\b(telesn|telocvik)/, "TEV"],
  [/\b(vychova ke zdravi)/, "VZB"],
  [/\b(pracovni|polytechn|prakticke cinnosti)/, "TCH"],
  [/\b(osobnostni a socialni)/, "OSV"],
];

export function rvpSubjectCode(rvp: Pick<Rvp, "subjects">, subject: string | null | undefined): string | null {
  const s = fold(subject ?? "").trim();
  if (!s) return null;
  const byCode = rvp.subjects().find((o) => fold(o.code) === s);
  if (byCode) return byCode.code;
  for (const [re, code] of SUBJECT_ALIASES) if (re.test(s)) return code;
  return rvp.subjects().find((o) => fold(o.name).startsWith(s) || s.startsWith(fold(o.name)))?.code ?? null;
}

export interface RvpSearchResult {
  source: "live" | "snapshot";
  subject: { code: string; name: string } | null;
  /** The thematic area the question named, when one matched: then every outcome of it is listed. */
  strand: string | null;
  strands: string[];
  outcomes: { code: string; text: string; stage: string; strand: string | null }[];
}

/** "7. ročník", "sedmička", "2. stupeň" → the RVP stage ("1" or "2"); RVP ZV 2025 sets outcomes for the end of grades 3, 5 and 9. */
export function rvpStageOf(text: string | null | undefined): "1" | "2" | null {
  const s = fold(text ?? "");
  // Secondary school and the upper years of a multi-year gymnázium are not RVP ZV.
  if (/\bss\b|stredn|kvint|sext|septim|oktav/.test(s)) return null;
  if (/\bprim|sekund|tercie|kvart/.test(s)) return "2";
  if (/\b2\.? ?stup|druh\w* stup/.test(s)) return "2";
  if (/\b1\.? ?stup|prv\w* stup/.test(s)) return "1";
  const grade = Number(s.match(/\b([1-9])\.? ?(roc|tr|trid)/)?.[1] ?? s.match(/\b([1-9])\.[a-z]\b/)?.[1] ?? NaN);
  if (grade >= 1 && grade <= 9) return grade <= 5 ? "1" : "2";
  return null;
}

/**
 * Expected learning outcomes of RVP ZV 2025 for TinyBuddy (verbatim, with
 * codes): one subject and stage. When the question names a thematic area
 * ("Informační systémy"), all outcomes of that area are listed in order;
 * otherwise they are ranked by the words of the question, the area's name
 * counting as part of every outcome. Without words the subject's whole list.
 */
export async function searchRvp(opts: { subject?: string | null; stage?: "1" | "2" | null; query?: string | null; limit?: number }): Promise<RvpSearchResult> {
  const rvp = await loadRvp();
  const code = rvpSubjectCode(rvp, opts.subject);
  const subject = code ? rvp.subjects().find((o) => o.code === code) ?? null : null;
  const stages = opts.stage === "1" ? ["ZV3", "ZV5"] : opts.stage === "2" ? ["ZV9"] : null;
  const strandsOf = (obor: string | null) => (obor ? rvp.strands(obor) : []);
  const strandName = (o: RvpOutcome) => strandsOf(o.obor).find((k) => k.number === Number(o.strand))?.name ?? null;
  const pool = rvp
    .outcomes(code ? { kind: "obor", obor: code } : { kind: "obor" })
    .filter((o) => !stages || stages.includes(o.stage));
  const byCode = (a: RvpOutcome, b: RvpOutcome) => a.code.localeCompare(b.code, "cs", { numeric: true });
  const shape = (o: RvpOutcome) => ({ code: o.code, text: o.text, stage: o.stage, strand: strandName(o) });
  const words = [...stems(opts.query ?? "")].map((w) => w.slice(0, 5));

  // A thematic area named in the question: its whole list, nothing else.
  const strands = strandsOf(code);
  const named = code
    ? strands
        .map((k) => {
          const own = [...stems(k.name)].map((w) => w.slice(0, 5));
          return { k, hits: own.filter((w) => words.includes(w)).length, size: own.length };
        })
        .filter((x) => x.hits > 0 && x.hits >= Math.min(2, x.size))
        .sort((a, b) => b.hits - a.hits)[0]?.k ?? null
    : null;
  if (named) {
    return {
      source: rvp.source,
      subject: subject ? { code: subject.code, name: subject.name } : null,
      strand: named.name,
      strands: strands.map((k) => k.name),
      outcomes: pool.filter((o) => Number(o.strand) === named.number).sort(byCode).map(shape),
    };
  }

  const limit = opts.limit ?? (words.length ? 10 : 40);
  let scored = pool
    .map((o) => {
      const own = [...stems(`${o.text} ${strandName(o) ?? ""}`)].map((w) => w.slice(0, 5));
      return { o, score: words.filter((w) => own.includes(w)).length };
    })
    .filter((x) => !words.length || x.score > 0)
    .sort((a, b) => b.score - a.score || byCode(a.o, b.o));
  // No word matched within a known subject: the subject's whole list is still the honest answer.
  if (!scored.length && code) scored = pool.map((o) => ({ o, score: 0 })).sort((a, b) => byCode(a.o, b.o));
  return {
    source: rvp.source,
    subject: subject ? { code: subject.code, name: subject.name } : null,
    strand: null,
    strands: strands.map((k) => k.name),
    outcomes: scored.slice(0, limit).map(({ o }) => shape(o)),
  };
}

/** One outcome with the levels of the RVP methodological support (Minimální doporučená úroveň, Na začátku, Na cestě, Splněno…). */
export async function rvpOutcomeDetail(code: string): Promise<{ outcome: RvpOutcome; strand: string | null; levels: { name: string; text: string[] }[] } | null> {
  const c = code.trim().toUpperCase();
  const rvp = await loadRvp();
  const outcome = rvp.outcome(c);
  if (!outcome) return null;
  const file = outcome.kind === "obor" ? (outcome.obor ? `obory/${outcome.obor}` : null) : outcome.kind;
  const detail = file
    ? await cached<LevelDetail>(
        `rvp:${file}`,
        async () => JSON.parse(await fetchText(`${mapaConfig().baseUrl}rvp/${file}.json`)) as LevelDetail,
        () => (snapshotLevels ??= JSON.parse(MAPA_SNAPSHOT.rvpLevels) as LevelDetail),
      )
    : {};
  const strand = outcome.obor ? rvp.strands(outcome.obor).find((k) => k.number === Number(outcome.strand))?.name ?? null : null;
  return {
    outcome,
    strand,
    levels: (detail[c]?.urovne ?? []).map((u) => ({ name: u.nazev, text: (u.bloky ?? []).map((b) => b.x).filter(Boolean) })),
  };
}

/** Key competences, cross-curricular themes or basic literacies, as a short list. */
export async function rvpCategories(kind: "kk" | "pt" | "zg"): Promise<RvpCategory[]> {
  return (await loadRvp()).categories(kind);
}

export async function rvpOutcome(code: string): Promise<RvpOutcome | null> {
  return (await loadRvp()).outcome(code);
}

type LevelDetail = Record<string, { urovne?: { nazev: string; bloky?: { t: string; x: string }[] }[] }>;

let snapshotLevels: LevelDetail | null = null;

/** Which detail file holds an outcome: `kk`, `pt`, `zg` or `obory/<OBOR>`. */
function detailFileOf(code: string): string | null {
  const [area, obor] = code.split("-");
  if (!area) return null;
  if (area.startsWith("PT")) return "pt";
  if (area.startsWith("ZG")) return "zg";
  // KKU, KKK, KKT, KOB, KOS, KPP, KRP, KDI
  if (/^K[A-Z]{2}$/.test(area)) return "kk";
  return obor && /^[A-Z]{3}$/.test(obor) ? `obory/${obor}` : null;
}

/**
 * The "Splněno" level (or the last level) of an outcome from the RVP
 * methodological support, as plain text; "" when unknown.
 */
export async function rvpLevelText(code: string): Promise<string> {
  const c = code.trim().toUpperCase();
  const rvp = await loadRvp();
  const o = rvp.outcome(c);
  const file = o ? (o.kind === "obor" ? (o.obor ? `obory/${o.obor}` : null) : o.kind) : detailFileOf(c);
  if (!file) return "";
  const detail = await cached<LevelDetail>(
    `rvp:${file}`,
    async () => JSON.parse(await fetchText(`${mapaConfig().baseUrl}rvp/${file}.json`)) as LevelDetail,
    () => (snapshotLevels ??= JSON.parse(MAPA_SNAPSHOT.rvpLevels) as LevelDetail),
  );
  const levels = detail[c]?.urovne ?? [];
  const level = levels.find((u) => fold(u.nazev) === "splneno") ?? levels[levels.length - 1];
  return (level?.bloky ?? []).map((b) => b.x).filter(Boolean).join(" ").trim();
}
