// @vitest-environment node
import { describe, expect, it } from "vitest";
import { BUDDY_TOOLS } from "../../api/_lib/buddy";
import { matchSkills, parseSkill, SKILL_INSTRUCTIONS, SKILL_TOOLS, SKILLS, skillForTool, withSkill } from "./skills";

describe("Tiny's skills", () => {
  it("moves a conversation to the skill whose tool ran, only when another skill is picked", () => {
    expect(skillForTool("asistent_lekce", "didaktik")).toBe("lekce");
    expect(skillForTool("asistent_lekce", "lekce")).toBeNull();
    expect(skillForTool("asistent_lekce", null)).toBeNull();
    expect(skillForTool("najdi_metody", "didaktik")).toBeNull();
  });

  it("lets the didactic advisor turn a topic into lesson ideas and a worked-out lesson", () => {
    expect(SKILL_TOOLS.didaktik).toEqual(expect.arrayContaining(["asistent_napady_lekce", "asistent_lekce"]));
    expect(SKILL_INSTRUCTIONS.didaktik).toContain("asistent_napady_lekce");
    expect(SKILL_INSTRUCTIONS.didaktik).toContain("Popis metody neopakuj");
  });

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

  it("gives every ready skill instructions and only tools Tiny has", () => {
    const names = BUDDY_TOOLS.map((t) => t.function.name);
    for (const s of SKILLS.filter((x) => x.ready)) {
      expect(SKILL_INSTRUCTIONS[s.id]).toBeTruthy();
      expect(SKILL_TOOLS[s.id]?.length).toBeGreaterThan(0);
      for (const t of SKILL_TOOLS[s.id]!) expect(names).toContain(t);
    }
  });
});
