// @vitest-environment node
import { describe, expect, it } from "vitest";
import { BUDDY_TOOLS } from "../../api/_lib/buddy";
import { matchSkills, parseSkill, SKILL_INSTRUCTIONS, SKILL_TOOLS, SKILLS, withSkill } from "./skills";

describe("Buddy's skills", () => {
  it("reads a skill mention at the start of a message", () => {
    expect(parseSkill("@lekce Navrhni lekci o zlomcích")).toMatchObject({ skill: { id: "lekce" }, text: "Navrhni lekci o zlomcích" });
    expect(parseSkill("  @tematicky-plan\nZeměpis 7. ročník").skill?.id).toBe("tematicky-plan");
    expect(parseSkill("Napiš e-mail na @lekce")).toMatchObject({ skill: null });
    expect(parseSkill("@neznamo ahoj")).toMatchObject({ skill: null, text: "@neznamo ahoj" });
    expect(withSkill("rvp", " Jaké výstupy? ")).toBe("@rvp Jaké výstupy?");
    expect(parseSkill(withSkill("hodnoceni", "Adam")).skill?.id).toBe("hodnoceni");
  });

  it("finds skills by what the teacher types after @, without accents", () => {
    expect(matchSkills("").length).toBe(SKILLS.length);
    expect(matchSkills("ind").map((s) => s.id)).toEqual(["individualizace"]);
    expect(matchSkills("hodnoc").map((s) => s.id)).toContain("hodnoceni");
    expect(matchSkills("radce").map((s) => s.id)).toEqual(["didaktik"]);
  });

  it("gives every ready skill instructions and only tools Buddy has", () => {
    const names = BUDDY_TOOLS.map((t) => t.function.name);
    for (const s of SKILLS.filter((x) => x.ready)) {
      expect(SKILL_INSTRUCTIONS[s.id]).toBeTruthy();
      expect(SKILL_TOOLS[s.id]?.length).toBeGreaterThan(0);
      for (const t of SKILL_TOOLS[s.id]!) expect(names).toContain(t);
    }
  });
});
