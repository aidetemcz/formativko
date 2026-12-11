import { describe, expect, it } from "vitest";
import { diagnosisTerms } from "./needsCheck";
import { hasNeeds, needsForAi } from "@/constants/supportNeeds";

describe("diagnosisTerms", () => {
  it("catches diagnoses and medical words", () => {
    expect(diagnosisTerms("Má dyslexii a ADHD.")).toEqual(expect.arrayContaining(["dyslexii", "ADHD"]));
    expect(diagnosisTerms("Porucha pozornosti")).toContain("Porucha");
    expect(diagnosisTerms("bere léky na epilepsii").length).toBeGreaterThan(0);
  });
  it("lets concrete needs through", () => {
    expect(diagnosisTerms("Při sčítání potřebuje více času.")).toEqual([]);
    expect(diagnosisTerms("Je pasivní ve skupině, pomůže mu role.")).toEqual([]);
    expect(diagnosisTerms("Přidat úkoly navíc")).toEqual([]);
  });
});

describe("needs of a pupil", () => {
  it("counts the choice and the written needs", () => {
    expect(hasNeeds({ task_approach: "bezna_podpora", needs_text: "" })).toBe(false);
    expect(hasNeeds({ task_approach: "zvidavost" })).toBe(true);
    expect(hasNeeds({ task_approach: null, needs_text: "Více času" })).toBe(true);
  });
  it("tells the model the choice and the words, pseudonymised", () => {
    expect(needsForAi({ task_approach: "nizka_sebeduvera", needs_text: "Sedí vedle Evy." }, (s) => s.replace("Evy", "Modré vydry"))).toBe(
      "potřebuje větší podporu; slovy učitele: Sedí vedle Modré vydry.",
    );
    expect(needsForAi({ task_approach: null, needs_text: "" })).toBe("");
  });
});
