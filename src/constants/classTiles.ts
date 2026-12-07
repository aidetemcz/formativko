/**
 * Gradient tiles for classes (tokens `tile-1…3`, violet to soft pink, white
 * text), as in the reference dashboard. Picked by position in a list.
 */
export const CLASS_TILES = [
  "bg-gradient-to-br from-tile-1-from to-tile-1-to",
  "bg-gradient-to-br from-tile-2-from to-tile-2-to",
  "bg-gradient-to-br from-tile-3-from to-tile-3-to",
] as const;

export function classTile(index: number): string {
  return CLASS_TILES[((index % CLASS_TILES.length) + CLASS_TILES.length) % CLASS_TILES.length];
}
