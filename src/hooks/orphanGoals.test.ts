import { describe, expect, it } from "vitest";
import { orphanGoals } from "./usePlanLessons";

describe("orphanGoals", () => {
  it("keeps goals another lesson still uses", () => {
    expect(orphanGoals(["a", "b", "a"], ["b"])).toEqual(["a"]);
    expect(orphanGoals([], [])).toEqual([]);
  });
});
