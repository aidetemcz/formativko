import { useCallback, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Search } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useBuddyConversations, type BuddyConversation } from "@/hooks/useBuddy";
import { useStudents } from "@/hooks/useStudents";
import { depseudonymizeAll } from "@/lib/pseudonym";

const MENU_COUNT = 3;
const ALL_COUNT = 200;

const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Titles are stored with nicknames; the teacher sees the names. */
function useShowTitle() {
  const { data: students = [] } = useStudents();
  return useCallback((c: BuddyConversation) => depseudonymizeAll(c.title, students) || "Konverzace", [students]);
}

const titleLink = "block truncate rounded-lg px-4 py-1.5 text-sm text-subtle transition-colors hover:bg-sidebar-accent hover:text-foreground";

/** "Vaše konverzace" in the menu: the last three, and all of them in a search dialog. */
export function SidebarConversations({ labelClassName }: { labelClassName: string }) {
  const { data: recent = [] } = useBuddyConversations(MENU_COUNT);
  const showTitle = useShowTitle();
  const [open, setOpen] = useState(false);
  if (recent.length === 0) return null;

  return (
    <div className="px-2 pt-2">
      <p className={labelClassName}>Vaše konverzace</p>
      <ul className="mt-1">
        {recent.map((c) => (
          <li key={c.id}>
            <Link to={`/?konverzace=${c.id}`} className={titleLink}>
              {showTitle(c)}
            </Link>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => setOpen(true)} className="mt-1 px-4 text-sm text-muted-foreground hover:text-foreground">
        Zobrazit všechny
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        {/* In the middle, near the top, so the list grows downwards while searching. */}
        <DialogContent className="top-[12vh] max-w-xl translate-y-0 data-[state=closed]:slide-out-to-top-[10vh] data-[state=open]:slide-in-from-top-[10vh]">
          <DialogTitle>Vaše konverzace</DialogTitle>
          {open && <AllConversations onPick={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AllConversations({ onPick }: { onPick: () => void }) {
  const { data: all = [], isLoading } = useBuddyConversations(ALL_COUNT);
  const showTitle = useShowTitle();
  const [query, setQuery] = useState("");
  const rows = useMemo(() => {
    const q = fold(query.trim());
    const titled = all.map((c) => ({ c, title: showTitle(c) }));
    return q ? titled.filter((r) => fold(r.title).includes(q)) : titled;
  }, [all, query, showTitle]);

  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 rounded-full border px-4 py-2 focus-within:border-primary">
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Hledat v konverzacích"
          aria-label="Hledat v konverzacích"
          className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </label>
      <ul className="max-h-[60vh] overflow-y-auto">
        {rows.map(({ c, title }) => (
          <li key={c.id}>
            <Link to={`/?konverzace=${c.id}`} onClick={onPick} className="flex items-baseline gap-3 rounded-lg px-3 py-2 text-sm text-sidebar-foreground hover:bg-sidebar-accent hover:text-foreground">
              <span className="min-w-0 flex-1 truncate">{title}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{new Date(c.updated_at).toLocaleDateString("cs-CZ", { day: "numeric", month: "numeric" })}</span>
            </Link>
          </li>
        ))}
        {!isLoading && rows.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">Nic nenalezeno.</li>}
      </ul>
    </div>
  );
}
