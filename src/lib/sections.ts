/**
 * The two top-level parts of the menu (teacher's decision 11. 12. 2026):
 * Učivo — what is taught (subjects → plans → lessons) — and Třídy a žáci —
 * who is taught. Each is split inside by tabs; the menu item stays active on
 * every page of its part.
 */
export const UCIVO_TABS = [
  { label: "Předměty", to: "/predmety" },
  { label: "Tematické plány", to: "/plany" },
  { label: "Lekce", to: "/lekce" },
];
export const TRIDY_TABS = [
  { label: "Třídy", to: "/tridy" },
  { label: "Žáci", to: "/zaci" },
];

/** Paths that belong to each part (for the menu's active state). */
export const UCIVO_PATHS = ["/predmety", "/lekce", "/plany"];
export const TRIDY_PATHS = ["/tridy", "/zaci"];

export function inSection(pathname: string, paths: string[]): boolean {
  return paths.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
