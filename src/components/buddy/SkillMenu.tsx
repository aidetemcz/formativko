import { useRef } from "react";
import { Loader2, Paperclip, WandSparkles } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PLAN_FILE_TYPES } from "@/hooks/usePlanAttachment";
import { SKILLS, type SkillId } from "@/lib/skills";
import { cn } from "@/lib/utils";

/**
 * The bulb in Buddy's field opens the skills (also typed as @lekce…); beside
 * it, when the page handles files, a paperclip attaches a thematic plan or ŠVP.
 */
export function SkillMenu({
  onPick,
  onPicked,
  onFile,
  reading,
}: {
  onPick: (skill: SkillId) => void;
  /** Once the menu has closed after a pick: put the caret in the field. */
  onPicked?: () => void;
  onFile?: (file: File) => void;
  reading?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  // After picking a skill the caret belongs in the field, not back on the bulb.
  const picked = useRef(false);
  return (
    <div className="flex items-center gap-1">
      <DropdownMenu>
        {/* The bulb in a circle in the colour of the field's hint text. */}
        <DropdownMenuTrigger
          title="Dovednosti"
          aria-label="Dovednosti"
          className="flex h-9 w-9 items-center justify-center rounded-full bg-muted-foreground text-background transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          <WandSparkles className="h-5 w-5" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          side="bottom"
          className="w-72 space-y-0.5 rounded-xl p-4"
          onCloseAutoFocus={(e) => {
            if (picked.current) {
              e.preventDefault();
              onPicked?.();
            }
            picked.current = false;
          }}
        >
          <DropdownMenuLabel className="mb-2 px-2 py-0 text-xs font-semibold uppercase tracking-wider text-subtle">Dovednosti</DropdownMenuLabel>
          {SKILLS.map((s) => (
            <DropdownMenuItem
              key={s.id}
              disabled={!s.ready}
              title={`@${s.id} · ${s.hint}`}
              onSelect={() => {
                picked.current = true;
                onPick(s.id);
              }}
              // Rows spaced like the list of recent conversations.
              className="py-0 text-p font-normal"
            >
              {s.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {onFile && (
        // A paperclip without a circle: attaching a file (a thematic plan or ŠVP).
        <label
          title={reading ? "Čtu soubor…" : "Přiložit soubor (tematický plán nebo ŠVP)"}
          className={cn(
            "flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-within:ring-2 focus-within:ring-ring/40",
            reading && "pointer-events-none opacity-60",
          )}
        >
          {reading ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Paperclip className="h-5 w-5" aria-hidden="true" />}
          <span className="sr-only">{reading ? "Čtu soubor…" : "Přiložit soubor"}</span>
          <input
            ref={input}
            type="file"
            className="hidden"
            accept={PLAN_FILE_TYPES}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onFile(f);
              e.target.value = "";
            }}
          />
        </label>
      )}
    </div>
  );
}
