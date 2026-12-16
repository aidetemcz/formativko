import { CirclePlus, CircleX } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The one look of a filter or choice in the app (teacher's decision
 * 16. 12. 2026, from the lesson library's design): picked ones yellow with a
 * cross, the others outlined with a plus. Buttons stay for actions only.
 */
export function FilterChip({
  label,
  active,
  onToggle,
  count,
}: {
  label: React.ReactNode;
  active: boolean;
  onToggle: () => void;
  /** A small number after the label (e.g. lessons in a month). */
  count?: number;
}) {
  const Icon = active ? CircleX : CirclePlus;
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onToggle}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border py-1 pl-3.5 pr-1.5 text-sm transition-colors",
        active ? "border-primary bg-primary text-primary-foreground" : "border-border text-sidebar-foreground hover:border-foreground hover:text-foreground",
      )}
    >
      {label}
      {count !== undefined && <span className="text-xs opacity-75">{count}</span>}
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}
