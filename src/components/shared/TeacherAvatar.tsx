import { cn } from "@/lib/utils";
import { useAvatarUrl } from "@/hooks/useProfile";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return parts
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

/** The teacher's photo, or initials when there is none (zadání v3 kap. 5.2). */
export function TeacherAvatar({ name, path, className }: { name: string; path: string | null | undefined; className?: string }) {
  const { data: url } = useAvatarUrl(path);
  return (
    <span
      className={cn(
        "flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-soft text-xs font-medium text-brand-strong",
        className,
      )}
      aria-hidden
    >
      {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : initials(name)}
    </span>
  );
}
