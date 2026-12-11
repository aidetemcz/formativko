import { Link, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";

/** Tabs inside a part of the menu (Učivo, Třídy a žáci); the parts live in `src/lib/sections.ts`. */

export function SectionTabs({ tabs, label }: { tabs: { label: string; to: string }[]; label: string }) {
  const { pathname } = useLocation();
  return (
    <nav aria-label={label} className="mb-6 flex flex-wrap gap-2">
      {tabs.map((t) => {
        const active = pathname === t.to;
        return (
          <Link
            key={t.to}
            to={t.to}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-full border px-5 py-2 text-[0.9375rem] transition-colors",
              active ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground text-foreground hover:border-foreground",
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
