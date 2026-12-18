import { describe, expect, it } from "vitest";
import { isRvpOutcome, lessonOutcomes } from "./outcomes";

describe("outcomes", () => {
  it("tells an RVP outcome by its code", () => {
    expect(isRvpOutcome("MAT-MAT-001-ZV5-001 Řeší problémy s přirozenými čísly.")).toBe(true);
    expect(isRvpOutcome("Číslo a početní operace: písemné algoritmy násobení")).toBe(false);
  });
  it("moves an uncoded outcome to ŠVP", () => {
    expect(lessonOutcomes({ rvp_outcome: "Písemné násobení", svp_outcome: null })).toEqual({ rvp: "", svp: "Písemné násobení" });
    expect(lessonOutcomes({ rvp_outcome: "MAT-MAT-001-ZV5-001 Řeší…", svp_outcome: "Násobí" })).toEqual({ rvp: "MAT-MAT-001-ZV5-001 Řeší…", svp: "Násobí" });
  });
});
