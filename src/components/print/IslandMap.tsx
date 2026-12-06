import { cn } from "@/lib/utils";
import { islandPath, islandPositions, islandsPerRow } from "@/lib/print";

export interface Island {
  id: string;
  number: number;
  text: string;
  /** Only the projector highlights taught islands; the poster never does. */
  taught?: boolean;
}

/**
 * Islands of a topic on a winding path, with their number and the pupils'
 * goal. No names and no levels: pupils stick their own marks on the board,
 * so levels never turn into a public label to compare.
 */
export function IslandMap({ title, islands, highlight, className }: { title: string; islands: Island[]; highlight?: boolean; className?: string }) {
  const points = islandPositions(islands.length, islandsPerRow(islands.length));
  return (
    <div className={cn("relative aspect-[1.414] w-full text-foreground [container-type:inline-size]", className)} data-testid="island-map">
      <p className="absolute left-[3%] top-[2.5%] text-[2.4cqw] font-semibold">{title}</p>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <path d={islandPath(points)} fill="none" stroke="currentColor" strokeWidth="0.5" strokeDasharray="1.5 1.2" vectorEffect="non-scaling-stroke" className="text-muted-foreground" />
      </svg>
      {islands.map((island, i) => (
        <div
          key={island.id}
          className={cn(
            "absolute flex w-[17%] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-[0.4cqw] rounded-[45%] border-2 px-[1.2cqw] py-[1.4cqw] text-center",
            highlight && island.taught ? "border-primary bg-primary text-primary-foreground" : "border-foreground bg-accent",
          )}
          style={{ left: `${points[i].x}%`, top: `${points[i].y}%` }}
        >
          <span className="text-[2.6cqw] font-bold leading-none">{island.number}</span>
          <span className="text-[1.25cqw] leading-tight">{island.text}</span>
        </div>
      ))}
    </div>
  );
}
