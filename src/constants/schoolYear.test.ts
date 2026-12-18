import { describe, expect, it } from "vitest";
import { gradeFromClassName, gradeLabel, monthOrder, schoolMonthOf } from "./schoolYear";

describe("school year", () => {
  it("orders months from September to June, unknown last", () => {
    expect(monthOrder("září")).toBe(0);
    expect(monthOrder("Červen")).toBe(9);
    expect(monthOrder("")).toBe(10);
    expect(monthOrder(null)).toBe(10);
  });

  it("maps dates to school months", () => {
    expect(schoolMonthOf(new Date(2026, 9, 5))).toBe("říjen");
    expect(schoolMonthOf(new Date(2026, 7, 30))).toBe("září");
  });

  it("reads the grade from a class name", () => {
    expect(gradeFromClassName("7.B")).toBe("7. ročník");
    expect(gradeFromClassName("Prima")).toBe("Prima");
    expect(gradeFromClassName("Žlutá třída 3.")).toBe("3. ročník");
    expect(gradeFromClassName({ name: "Žlutá", grade: "zs-3" })).toBe("3. ročník ZŠ");
    expect(gradeFromClassName({ name: "Prima", grade: "gym-1" })).toBe("prima víceletého gymnázia (odpovídá 6. ročníku ZŠ)");
    expect(gradeFromClassName({ name: "4.B", grade: null })).toBe("4. ročník");
    expect(gradeLabel("ss-2")).toBe("2. ročník SŠ");
    expect(gradeLabel("zs-9")).toBe("9. třída ZŠ");
    expect(gradeFromClassName("Třída 2.0")).toBe("Třída 2.0");
  });
});
