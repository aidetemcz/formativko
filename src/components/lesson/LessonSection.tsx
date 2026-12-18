import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A main block of the lesson page: a heading and one line under it, on the
 * page with no frame — only what the teacher fills in has a box (teacher's
 * decision 18. 12. 2026). Blocks are parted by a thin line.
 */
export function LessonSection({
  id,
  title,
  hint,
  aside,
  plain,
  children,
}: {
  id: string;
  title: string;
  hint?: ReactNode;
  aside?: ReactNode;
  /** The first block: no dividing line above it. */
  plain?: boolean;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={cn("space-y-7", !plain && "border-t pt-12")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <h2 id={id} className="text-xl font-normal">
            {title}
          </h2>
          {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

/**
 * What the teacher needs less often (goal and criteria, history, settings):
 * closed by default, opened with one click.
 */
export function LessonFold({
  title,
  hint,
  defaultOpen,
  children,
}: {
  title: string;
  hint?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <details className="group border-t" open={defaultOpen}>
      <summary className="flex min-h-[4.5rem] cursor-pointer list-none items-center justify-between gap-3 py-4 [&::-webkit-details-marker]:hidden">
        <span className="space-y-0.5">
          <span className="block text-lg font-normal">{title}</span>
          {hint && <span className="block text-sm text-muted-foreground">{hint}</span>}
        </span>
        <ChevronDown className={cn("h-5 w-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180")} aria-hidden="true" />
      </summary>
      <div className="pb-10 pt-2">{children}</div>
    </details>
  );
}
