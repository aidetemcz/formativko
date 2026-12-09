import { cn } from "@/lib/utils";

/**
 * The round tool buttons in Tiny's field (skills, file, search): the same
 * size, a violet outline without fill; yellow while the tool is on (a skill
 * picked, a file attached, searching). Clicking an active one turns it off.
 */
export function toolButtonClass(active: boolean, extra?: string) {
  return cn(
    "flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
    active
      ? "border-primary bg-primary text-primary-foreground hover:opacity-90"
      : "border-muted-foreground bg-transparent text-muted-foreground hover:text-foreground",
    extra,
  );
}

/** Icons in the tool buttons. */
export const TOOL_ICON = "h-[1.125rem] w-[1.125rem]";
