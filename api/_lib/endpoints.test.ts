import { describe, expect, it } from "vitest";

const NAMES = [
  "buddy-chat", "check-evaluation", "extract-names", "formulate-goal", "generate-criteria", "generate-evaluation",
  "plan-rows", "read-paper", "transcribe",
];

describe("every AI endpoint is a loadable Vercel function", () => {
  it.each(NAMES)("%s", async (name) => {
    const mod = await import(`../${name}.ts`);
    expect(typeof mod.default).toBe("function");
    // Vercel reads maxDuration from the exported config; these call OpenAI and
    // routinely need far more than the 10s default.
    // Buddy chains several assistants in one answer.
    expect(mod.config?.maxDuration).toBe(name === "buddy-chat" ? 300 : 60);
  });

  it("matches the function names the client can call", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/lib/ai.ts", "utf8");
    for (const n of NAMES) expect(src).toContain(`"${n}"`);
  });
});
