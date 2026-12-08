import { useCallback, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Search, Trash2 } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { useBuddyConversations, useDeleteConversation } from "@/hooks/useBuddy";
import { useStudents } from "@/hooks/useStudents";
import { usePageTitle } from "@/hooks/usePageTitle";
import { CONTEXT_LABELS } from "@/lib/buddy";
import { depseudonymizeAll } from "@/lib/pseudonym";

const ALL_COUNT = 200;
const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const date = (iso: string) => new Date(iso).toLocaleDateString("cs-CZ", { day: "numeric", month: "numeric", year: "numeric" });

/**
 * All of Buddy's conversations, in the body of the page like the welcome chat:
 * a search field on top, the list under it (titles shown with names, stored with nicknames).
 */
export default function Konverzace() {
  usePageTitle("Vaše konverzace");
  const { data: conversations = [], isLoading } = useBuddyConversations(ALL_COUNT);
  const { data: students } = useStudents();
  const remove = useDeleteConversation();
  const [query, setQuery] = useState("");
  const show = useCallback((text: string) => depseudonymizeAll(text, students ?? []), [students]);

  const rows = useMemo(() => {
    const q = fold(query.trim());
    const all = conversations.map((c) => ({
      c,
      title: show(c.title) || "Konverzace",
      context: "kind" in c.context ? `${CONTEXT_LABELS[c.context.kind]} ${show(c.context.label)}` : "",
    }));
    return q ? all.filter((r) => fold(`${r.title} ${r.context}`).includes(q)) : all;
  }, [conversations, query, show]);

  return (
    <AppLayout>
      <div className="mx-auto max-w-5xl space-y-10 pb-6">
        <h1 className="pt-6 text-3xl font-light md:pt-10 md:text-[2.125rem] md:leading-tight">Vaše konverzace</h1>

        <label className="flex items-center gap-3 rounded-3xl border border-primary px-5 py-4">
          <Search className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Hledat v konverzacích"
            aria-label="Hledat v konverzacích"
            className="w-full bg-transparent text-p outline-none placeholder:text-muted-foreground"
          />
        </label>

        <section aria-label="Seznam konverzací">
          <ul className="space-y-0.5">
            {rows.map(({ c, title, context }) => (
              <li key={c.id} className="group flex items-center gap-2">
                <Link to={`/?konverzace=${c.id}`} className="flex min-w-0 flex-1 items-center gap-3 text-p text-subtle hover:text-foreground">
                  <span className="min-w-0 flex-1 truncate">
                    {title}
                    {context && <span className="text-muted-foreground"> · {context}</span>}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{date(c.updated_at)}</span>
                </Link>
                <Button
                  variant="ghost"
                  size="icon"
                  className="-my-0.5 h-6 w-6 opacity-0 group-hover:opacity-100 focus:opacity-100"
                  title="Smazat konverzaci"
                  aria-label="Smazat konverzaci"
                  onClick={() => remove.mutate(c.id)}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
          {!isLoading && rows.length === 0 && (
            <p className="text-p text-muted-foreground">{query ? "Nic nenalezeno." : "Zatím žádné konverzace. Zeptejte se Buddyho na úvodní stránce."}</p>
          )}
        </section>
      </div>
    </AppLayout>
  );
}
