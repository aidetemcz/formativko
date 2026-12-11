import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** A main block of the lesson page: a white card with a heading and one line under it. */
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
  /** No card: the block sits on the page, aligned with the header (the course of the lesson). */
  plain?: boolean;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={cn("space-y-4", plain ? "pt-4" : "rounded-2xl border bg-card p-5 sm:p-7")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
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
    <details className="group rounded-2xl border bg-card px-5 sm:px-7" open={defaultOpen}>
      <summary className="flex min-h-[4.5rem] cursor-pointer list-none items-center justify-between gap-3 py-4 [&::-webkit-details-marker]:hidden">
        <span className="space-y-0.5">
          <span className="block text-lg font-normal">{title}</span>
          {hint && <span className="block text-sm text-muted-foreground">{hint}</span>}
        </span>
        <ChevronDown className={cn("h-5 w-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180")} aria-hidden="true" />
      </summary>
      <div className="pb-6">{children}</div>
    </details>
  );
}
