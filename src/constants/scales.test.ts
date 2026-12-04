import { describe, expect, it } from "vitest";
import {
  compareLevels,
  getLevel,
  getScale,
  isLevelCode,
  isMastered,
  levelCodes,
  pupilSentence,
  scaleForModel,
} from "./scales";

describe("level scales", () => {
  it("keeps JČTÚ and Eduvia in their order", () => {
    expect(levelCodes("jctu")).toEqual(["J", "C", "T", "U"]);
    expect(levelCodes("eduvia")).toEqual(["D", "C", "BM", "BP", "A", "Z"]);
    expect(compareLevels("eduvia", "BM", "BP")).toBeLessThan(0);
  });

  it("never reads C without its scale", () => {
    expect(getLevel("jctu", "C")?.label).toBe("Částečně osvojeno");
    expect(getLevel("eduvia", "C")?.label).toBe("Dosahuje základní úrovně");
    expect(isLevelCode("jctu", "BP")).toBe(false);
    expect(isLevelCode("eduvia", "U")).toBe(false);
  });

  it("defines “zvládá” in one place for both scales", () => {
    expect(["J", "C", "T", "U"].filter((c) => isMastered("jctu", c))).toEqual(["T", "U"]);
    expect(["D", "C", "BM", "BP", "A", "Z"].filter((c) => isMastered("eduvia", c))).toEqual(["A", "Z"]);
  });

  it("reads old rows as JČTÚ and the model as its scale", () => {
    expect(getScale(null).code).toBe("jctu");
    expect(scaleForModel("eduvia")).toBe("eduvia");
    expect(scaleForModel("vysvedceni_jinak")).toBe("jctu");
    expect(scaleForModel(undefined)).toBe("jctu");
  });

  it("falls back to the general pupil sentence", () => {
    expect(pupilSentence("eduvia", "D", { D: " " })).toBe("Zatím nezvládám.");
    expect(pupilSentence("eduvia", "A", { A: "Sám porovnám obě oblasti." })).toBe("Sám porovnám obě oblasti.");
  });

  it("has no imports, so the /api functions can use it", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync("src/constants/scales.ts", "utf8");
    expect(source).not.toMatch(/^import /m);
  });
});
