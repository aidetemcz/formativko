import { useSyncExternalStore } from "react";
import type { GenerationStatus } from "@/lib/lessonGeneration";

/**
 * Where each lesson is in a running generation queue, kept outside the page:
 * the queue goes on when the teacher leaves the plan, so its spinners must
 * still be there when they come back (teacher's decision 18. 12. 2026).
 * Lives as long as the browser tab.
 */
export type GenerationState = { state: GenerationStatus; error?: string };
type Statuses = Record<string, GenerationState>;

let statuses: Statuses = {};
const listeners = new Set<() => void>();

export function setGenerationStatus(update: Statuses | ((prev: Statuses) => Statuses)) {
  statuses = typeof update === "function" ? update(statuses) : update;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Every lesson's generation status; lessons not in it are idle. */
export function useGenerationStatus(): Statuses {
  return useSyncExternalStore(subscribe, () => statuses, () => statuses);
}
