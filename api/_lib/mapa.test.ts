// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  conceptForPrompt,
  conceptsByIds,
  loadRvp,
  loadSubjectMap,
  mapSubjectFor,
  mergeMap,
  pickConcepts,
  rankConcepts,
  resetMapaCache,
  rvpCategories,
  rvpLevelText,
  stageOf,
  type MapConcept,
} from "./mapa.js";

const YAML = `
meta:
  verze: test
temata:
- id: o-algebra
  nazev: Algebra
concepts:
- id: k-pomer
  nazev: Poměr
  tema: o-algebra
  vrstva: core
  stupne: {zs1: false, zs2: true}
  popis: Poměr porovnává dvě veličiny.
  rvp:
  - kod: MAT-MAT-002-ZV9-001
    vystup: Řeší úlohy s poměrem.
  miskoncepce:
  - Na pořadí členů nezáleží.
  marzano:
    u1:
      informace:
        cile:
        - text: Žák uvede, co vyjadřuje poměr.
          proces: vybaveni
        kriteria:
        - Správně pojmenuje členy poměru.
- id: k-scitani
  nazev: Sčítání
  tema: o-algebra
  vrstva: core
  stupne: {zs1: true, zs2: false}
  popis: ''
`;

const OVERLAY = {
  km_concept_overrides: [
    { concept_id: "k-scitani", patch: { popis: "Sčítání spojuje dvě skupiny dohromady." } },
    { concept_id: "ovu:INF-INF-001-ZV9-005", patch: { stav: "zkontrolovano" } },
  ],
  km_concepts_new: [
    { id: "k-procento", data: { id: "k-procento", nazev: "Procento", tema: "o-algebra", vrstva: "core" } },
    { id: "k-cizi", data: { id: "k-cizi", nazev: "Cizí", tema: "o-jina-mapa" } },
  ],
  km_microkoncepty: [{ id: "m-1", parent_id: "k-pomer", data: { nazev: "Převrácený poměr" }, ord: 1 }],
};

let failing = false;
let calls: string[] = [];

beforeEach(() => {
  resetMapaCache();
  failing = false;
  calls = [];
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(url);
    if (failing) throw new Error("network down");
    if (url.endsWith("Matematika/knowledge-map.yaml")) return new Response(YAML);
    const table = Object.keys(OVERLAY).find((t) => url.includes(`/rest/v1/${t}?`));
    if (table) return new Response(JSON.stringify(OVERLAY[table as keyof typeof OVERLAY]));
    if (url.endsWith("rvp/index.json"))
      return new Response(
        JSON.stringify({
          oblasti: [],
          kk: [{ kod: "KKU", nazev: "Klíčová kompetence k učení", slozky: [{ kod: "USU", nazev: "Umění se učit" }] }],
          zg: [],
          pt: [],
          ovu: [{ kod: "KKU-USU-000-ZV5-001", zneni: "Monitoruje své procesy učení.", typ: "kk", oblast: "KKU", slozka: "USU", ub: "ZV5" }],
        }),
      );
    return new Response("not found", { status: 404 });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("loadSubjectMap", () => {
  it("merges the overlay like the map app", async () => {
    const map = await loadSubjectMap("Matematika");
    expect(map.source).toBe("live");
    const byId = new Map(map.concepts.map((c) => [c.id, c]));
    expect(byId.get("k-scitani")?.popis).toBe("Sčítání spojuje dvě skupiny dohromady.");
    expect(byId.get("k-procento")?.temaNazev).toBe("Algebra");
    expect(byId.has("k-cizi")).toBe(false);
    expect(byId.get("k-pomer")?.mikrokoncepty).toEqual([{ id: "m-1", nazev: "Převrácený poměr" }]);
    expect(byId.get("k-pomer")?.goals[0]).toMatchObject({
      level: 1,
      dimension: "informace",
      text: "Žák uvede, co vyjadřuje poměr.",
      criterion: "Správně pojmenuje členy poměru.",
    });
    expect(calls.some((u) => u.includes("apikey"))).toBe(false);
  });

  it("caches the merged map", async () => {
    await loadSubjectMap("Matematika");
    const n = calls.length;
    await loadSubjectMap("Matematika");
    expect(calls.length).toBe(n);
  });

  it("falls back to the snapshot when the map cannot be reached", async () => {
    failing = true;
    const map = await loadSubjectMap("Matematika");
    expect(map.source).toBe("snapshot");
    expect(map.concepts.length).toBeGreaterThan(100);
    expect(map.concepts.find((c) => c.id === "k-pomer")?.goals.length).toBeGreaterThan(0);
    const inf = await loadSubjectMap("Informatika");
    expect(inf.concepts.every((c) => c.nazev && c.popis)).toBe(true);
  });

  it("keeps a new concept's id from replacing a base one", () => {
    const concepts = mergeMap(
      { temata: [{ id: "t", nazev: "T" }], concepts: [{ id: "a", nazev: "A", tema: "t" }] },
      { overrides: [], news: [{ id: "a", data: { id: "a", nazev: "Jiné A", tema: "t" } }], micros: [] },
    );
    expect(concepts.map((c) => c.nazev)).toEqual(["A"]);
  });
});

describe("pickConcepts", () => {
  it("prefers the RVP outcome code", async () => {
    const picked = await pickConcepts({
      subject: "Matematika a její aplikace",
      grade: "7. ročník",
      rvpCodes: ["MAT-MAT-002-ZV9-001"],
      text: "něco úplně jiného",
    });
    expect(picked.map((c) => c.id)).toEqual(["k-pomer"]);
  });

  it("finds concepts by text, accent-insensitive", async () => {
    const picked = await pickConcepts({ subject: "Matematika", grade: "", text: "Dnes budeme scitat" });
    expect(picked.map((c) => c.id)).toEqual(["k-scitani"]);
  });

  it("filters by stage", async () => {
    expect(await pickConcepts({ subject: "Matematika", grade: "3.A", text: "poměr" })).toEqual([]);
    expect((await pickConcepts({ subject: "Matematika", grade: "8. ročník", text: "poměr" }))[0].id).toBe("k-pomer");
  });

  it("returns nothing for a subject without a map", async () => {
    expect(await pickConcepts({ subject: "Dějepis", text: "poměr" })).toEqual([]);
  });

  it("works on the real snapshot", async () => {
    failing = true;
    const mat = await pickConcepts({ subject: "Matematika", grade: "7. ročník", text: "Procenta a jejich výpočet ze základu" });
    expect(mat.length).toBeGreaterThan(0);
    expect(mat.length).toBeLessThanOrEqual(3);
    expect(mat.some((c) => fold(c.nazev).includes("procent"))).toBe(true);
    const inf = await pickConcepts({ subject: "Informatika", grade: "4. ročník", text: "Algoritmus a jeho zápis" });
    expect(inf.length).toBeGreaterThan(0);
    expect(inf.every((c) => !c.stupne || c.stupne.zs1)).toBe(true);
  });
});

function fold(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

describe("helpers", () => {
  it("maps subject names", () => {
    expect(mapSubjectFor("Matematika")).toBe("Matematika");
    expect(mapSubjectFor("Matematika a její aplikace")).toBe("Matematika");
    expect(mapSubjectFor("Informatika")).toBe("Informatika");
    expect(mapSubjectFor("Český jazyk")).toBeNull();
    expect(mapSubjectFor("")).toBeNull();
  });

  it("reads the stage from a grade or class name", () => {
    expect(stageOf("3. ročník")).toBe("zs1");
    expect(stageOf("6.B")).toBe("zs2");
    expect(stageOf("Prima")).toBe("zs2");
    expect(stageOf("Sovičky")).toBeNull();
  });

  it("ranks by text when no code matches", () => {
    const c = (id: string, nazev: string, popis = ""): MapConcept => ({
      id, nazev, popis, tema: "t", temaNazev: "", podoblast: null, vrstva: "core", nadrazeny: null,
      stupne: null, rvp: [], goals: [], miskoncepce: [], stav: "draft", mikrokoncepty: [],
    });
    const list = [c("a", "Zlomek"), c("b", "Desetinné číslo", "Číslo zapsané s desetinnou čárkou, vztah ke zlomkům.")];
    expect(rankConcepts(list, { text: "Sčítání zlomků", rvpCodes: ["X"] }).map((x) => x.id)).toEqual(["a"]);
  });

  it("writes a prompt block", async () => {
    const [pomer] = await conceptsByIds("Matematika", ["k-pomer", "neexistuje"]);
    const block = conceptForPrompt(pomer);
    expect(block).toContain("Koncept z mapy znalostí: Poměr (oblast Algebra)");
    expect(block).toContain("Kritérium: Správně pojmenuje členy poměru.");
    expect(block).toContain("Na pořadí členů nezáleží.");
  });
});

describe("loadRvp", () => {
  it("reads categories and outcomes live", async () => {
    const rvp = await loadRvp();
    expect(rvp.source).toBe("live");
    expect(rvp.outcome("KKU-USU-000-ZV5-001")?.text).toBe("Monitoruje své procesy učení.");
    expect(await rvpCategories("kk")).toEqual([
      { code: "KKU", name: "Klíčová kompetence k učení", parts: [{ code: "KKU-USU", name: "Umění se učit" }] },
    ]);
  });

  it("falls back to the snapshot", async () => {
    failing = true;
    const rvp = await loadRvp();
    expect(rvp.source).toBe("snapshot");
    expect(rvp.categories("pt").length).toBeGreaterThan(0);
    expect(rvp.outcomes({ kind: "obor", obor: "MAT" }).length).toBeGreaterThan(10);
    const mat = rvp.outcomes({ kind: "obor", obor: "MAT" })[0];
    expect(await rvpLevelText(mat.code)).not.toBe("");
  });
});
