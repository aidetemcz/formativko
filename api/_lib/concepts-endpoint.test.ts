// @vitest-environment node
/** api/concepts end to end, with the map unreachable (snapshot) and a fake sign-in. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetMapaCache } from "./mapa.js";

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "t1" } }, error: null }) },
  }),
}));

beforeEach(() => {
  process.env.SUPABASE_URL = "https://db.test";
  process.env.SUPABASE_ANON_KEY = "anon";
  resetMapaCache();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", async () => {
    throw new Error("network down");
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function call(body: unknown, authorization = "Bearer token") {
  const { default: handler } = await import(`../${"concepts"}.ts`);
  const res = {
    statusCode: 0,
    body: "",
    setHeader: () => res,
    status(code: number) {
      res.statusCode = code;
      return res;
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
  const headers: Record<string, string> = { host: "x" };
  if (authorization) headers.authorization = authorization;
  await handler({ method: "POST", url: "/api/concepts", headers, body } as never, res as never);
  return { status: res.statusCode, body: JSON.parse(res.body) };
}

describe("concepts", () => {
  it("picks concepts for a lesson", async () => {
    const { status, body } = await call({ subject: "Matematika", grade: "7. ročník", text: "Poměr a jeho zápis" });
    expect(status).toBe(200);
    expect(body.concepts.length).toBeGreaterThan(0);
    expect(body.concepts.length).toBeLessThanOrEqual(3);
    const pomer = body.concepts.find((c: { id: string }) => c.id === "k-pomer");
    expect(pomer).toMatchObject({ nazev: "Poměr", tema: "Algebra", hasGoals: true });
    expect(pomer.misconceptions.length).toBeGreaterThan(0);
    expect(Object.keys(pomer).sort()).toEqual(["hasGoals", "id", "misconceptions", "nazev", "popis", "promptText", "tema"]);
    // The prompts get the concept as text: name, description, misconceptions.
    expect(pomer.promptText).toContain("Poměr");
  });

  it("returns concepts by id", async () => {
    const { body } = await call({ subject: "Matematika", ids: ["k-pomer", "nic"] });
    expect(body.concepts.map((c: { id: string }) => c.id)).toEqual(["k-pomer"]);
  });

  it("returns no concepts for a subject without a map", async () => {
    const { status, body } = await call({ subject: "Dějepis", grade: "7. ročník", text: "Husité" });
    expect(status).toBe(200);
    expect(body.concepts).toEqual([]);
  });

  it("lists key competences, themes and literacies", async () => {
    const { body } = await call({ action: "rvp", kind: "kk" });
    expect(body.items.length).toBeGreaterThan(5);
    expect(body.items[0]).toMatchObject({ code: expect.any(String), name: expect.any(String) });
    expect((await call({ action: "rvp", kind: "nic" })).status).toBe(400);
  });

  it("requires a signed-in teacher", async () => {
    expect((await call({ subject: "Matematika", text: "poměr" }, "")).status).toBe(401);
  });
});
