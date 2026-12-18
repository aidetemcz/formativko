import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { setGenerationStatus, useGenerationStatus } from "./generationStore";

describe("generationStore", () => {
  it("keeps statuses across unmount and remount", () => {
    const first = renderHook(() => useGenerationStatus());
    act(() => setGenerationStatus((prev) => ({ ...prev, l1: { state: "running" } })));
    expect(first.result.current.l1.state).toBe("running");
    first.unmount();
    const again = renderHook(() => useGenerationStatus());
    expect(again.result.current.l1.state).toBe("running");
    act(() => setGenerationStatus({}));
  });
});
