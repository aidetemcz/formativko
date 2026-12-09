import { describe, expect, it } from "vitest";
import { designAsText, flowFromDesign, phaseTimes, phasesByEur, type LessonDesign } from "./lessonDesign";

const design: LessonDesign = {
  title: "Dostaň se tam včas",
  topic: "jízdní řády",
  overview: "Dvojice plánují cestu autobusem.",
  develops: "komunikaci",
  social_form: "dvojice",
  materials: ["projektor"],
  preparation: ["Vyberte cíl."],
  phases: [
    { eur: "evokace", name: "Úvod", minutes: 5, teacher: "Představí situaci.", pupils: "Odhadují.", description: "", steps: [], prompts: [] },
    { eur: "evokace", name: "Rozehřátí", minutes: 7, teacher: "Promítne řád.", pupils: "Hledají.", description: "", steps: [], prompts: ["Jede spoj v sobotu?"] },
    { eur: "uvedomeni", name: "Navigátor a dispečer", minutes: 18, teacher: "Rozdá role.", pupils: "Plánují.", description: "Zády k sobě.", steps: ["Plánování (7 min)."], prompts: [] },
    { eur: "reflexe", name: "Sdílení", minutes: 15, teacher: "Vede rozhovor.", pupils: "Porovnávají.", description: "", steps: [], prompts: [] },
  ],
  faster: ["Druhá varianta cesty."],
  support: [],
  tips: [],
};

describe("lesson design", () => {
  it("times the table rows and groups activities by E-U-R", () => {
    expect(phaseTimes(design.phases)).toEqual(["0–5 min", "5–12 min", "12–30 min", "30–45 min"]);
    expect(phasesByEur(design.phases).map((g) => [g.eur, g.phases.length])).toEqual([
      ["evokace", 2],
      ["uvedomeni", 1],
      ["reflexe", 1],
    ]);
  });

  it("keeps the activities in the lesson's stored course and text", () => {
    const flow = flowFromDesign(design, 45);
    expect(flow).toMatchObject({ model: "eur", minutes: 45, materials: ["projektor"], preparation: ["Vyberte cíl."], faster: ["Druhá varianta cesty."] });
    expect(flow.phases[2]).toMatchObject({ name: "Uvědomění si významu", method: "Navigátor a dispečer", description: "Zády k sobě.", evidence: [] });
    const text = designAsText(design);
    expect(text).toContain("Uvědomění si významu – Navigátor a dispečer (12–30 min)");
    expect(text).toContain("- Jede spoj v sobotu?");
  });
});
