import { describe, expect, it } from "vitest";
import { isOutdated } from "./appVersion";

describe("app version", () => {
  it("never asks for a reload without both versions (development, tests)", () => {
    expect(isOutdated("abc")).toBe(false);
    expect(isOutdated("")).toBe(false);
    expect(isOutdated(undefined)).toBe(false);
  });
});
