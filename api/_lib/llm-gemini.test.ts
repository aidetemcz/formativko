// @vitest-environment node
import { describe, expect, it } from "vitest";
import { geminiReason, isEuLocation } from "./llm-gemini.js";

describe("geminiReason", () => {
  it("passes on what Vertex AI said", () => {
    const e = Object.assign(new Error('got status: 403 Forbidden. {"error":{"code":403,"message":"Permission denied on resource project x.","status":"PERMISSION_DENIED"}}'), { status: 403 });
    expect(geminiReason(e)).toBe("403 PERMISSION_DENIED: Permission denied on resource project x.");
  });
  it("keeps a plain message", () => {
    expect(geminiReason(new Error("fetch failed"))).toBe("fetch failed");
  });
});

describe("isEuLocation", () => {
  it("takes EU regions and the EU multi-region, nothing else", () => {
    expect(isEuLocation("europe-west3")).toBe(true);
    expect(isEuLocation("eu")).toBe(true);
    expect(isEuLocation("global")).toBe(false);
    expect(isEuLocation("us-central1")).toBe(false);
  });
});
