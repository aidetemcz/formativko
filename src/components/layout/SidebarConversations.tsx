import { useCallback } from "react";
import { Link } from "react-router-dom";
import { useBuddyConversations, type BuddyConversation } from "@/hooks/useBuddy";
import { useStudents } from "@/hooks/useStudents";
import { depseudonymizeAll } from "@/lib/pseudonym";

const MENU_COUNT = 3;

/** Titles are stored with nicknames; the teacher sees the names. */
function useShowTitle() {
  const { data: students = [] } = useStudents();
  return useCallback((c: BuddyConversation) => depseudonymizeAll(c.title, students) || "Konverzace", [students]);
}

const titleLink = "block truncate rounded-lg px-4 text-p text-sidebar-foreground transition-colors hover:text-foreground";

/** "Vaše konverzace" in the menu: the last three; all of them live on /konverzace. */
export function SidebarConversations({ labelClassName }: { labelClassName: string }) {
  const { data: recent = [] } = useBuddyConversations(MENU_COUNT);
  const showTitle = useShowTitle();
  if (recent.length === 0) return null;

  return (
    <div className="px-2 pt-2">
      <p className={labelClassName}>Vaše konverzace</p>
      <ul className="mt-1 space-y-1">
        {recent.map((c) => (
          <li key={c.id}>
            <Link to={`/?konverzace=${c.id}`} className={titleLink}>
              {showTitle(c)}
            </Link>
          </li>
        ))}
      </ul>
      <Link to="/konverzace" className="mt-2 block px-4 text-sm text-muted-foreground hover:text-foreground">
        Zobrazit všechny
      </Link>
    </div>
  );
}
