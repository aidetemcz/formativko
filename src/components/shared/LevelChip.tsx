import { cn } from "@/lib/utils";
import { getLevel, type LevelCode, type ScaleCode } from "@/constants/scales";

/** Spelled out in full so Tailwind finds the classes. */
const JCTU_CLASSES: Record<string, string> = {
  J: "bg-jctu-j text-jctu-j-foreground border-jctu-t/60",
  C: "bg-jctu-c text-jctu-c-foreground border-jctu-c",
  T: "bg-jctu-t text-jctu-t-foreground border-jctu-t",
  U: "bg-jctu-u text-jctu-u-foreground border-jctu-u",
};

const EDUVIA_CLASSES: Record<string, string> = {
  D: "bg-eduvia-d text-eduvia-d-foreground border-eduvia-bp/60",
  C: "bg-eduvia-c text-eduvia-c-foreground border-eduvia-bm",
  BM: "bg-eduvia-bm text-eduvia-bm-foreground border-eduvia-bm",
  BP: "bg-eduvia-bp text-eduvia-bp-foreground border-eduvia-bp",
  A: "bg-eduvia-a text-eduvia-a-foreground border-eduvia-a",
  Z: "bg-eduvia-z text-eduvia-z-foreground border-eduvia-z",
};

interface LevelChipProps {
  level: LevelCode | string | null | undefined;
  /** The criterion's scale; JČTÚ when missing. */
  scale?: ScaleCode | string | null;
  /** Show the label ("Téměř osvojeno") next to the letter. */
  withLabel?: boolean;
  className?: string;
}

/**
 * One step of a level scale as a chip. An empty chip (dashed outline) marks a
 * missing level, so a grid shows at a glance who has not been assessed yet.
 */
export function LevelChip({ level, scale, withLabel = false, className }: LevelChipProps) {
  const info = level ? getLevel(scale, level) : undefined;
  if (!info) {
    return (
      <span
        className={cn(
          "inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-dashed border-input px-1.5 text-xs text-subtle",
          className,
        )}
        aria-label="Bez úrovně"
      >
        –
      </span>
    );
  }
  const classes = scale === "eduvia" ? EDUVIA_CLASSES : JCTU_CLASSES;
  return (
    <span
      className={cn(
        "inline-flex h-6 min-w-6 items-center justify-center gap-1.5 rounded-md border px-1.5 text-xs font-medium",
        classes[info.code],
        className,
      )}
      title={info.label}
      aria-label={info.label}
    >
      {info.letter}
      {withLabel && <span className="font-normal">{info.label}</span>}
    </span>
  );
}
