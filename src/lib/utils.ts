import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// The Figma text styles (tailwind.config.ts fontSize) are font sizes, not colours:
// without this, `text-p text-auth-muted` would drop `text-p`.
const twMerge = extendTailwindMerge({
  extend: { classGroups: { "font-size": [{ text: ["h2", "h3", "h4", "p", "small"] }] } },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
