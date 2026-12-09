import { useRef } from "react";
import { AtSign, Loader2, Paperclip } from "lucide-react";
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
import { TOOL_ICON, toolButtonClass } from "@/components/buddy/toolButton";

/**
 * The "@" in Tiny's field opens the skills (also typed as @lekce…); beside
 * it, when the page handles files, a paperclip attaches a thematic plan or
 * ŠVP. Both are outline circles that turn yellow while on (`toolButtonClass`);
 * clicking an active one takes the skill or the file away.
 */
export function SkillMenu({
  onPick,
  onPicked,
  onFile,
  reading,
  skillActive,
  onClearSkill,
  fileActive,
  onClearFile,
}: {
  onPick: (skill: SkillId) => void;
  /** Once the menu has closed after a pick: put the caret in the field. */
  onPicked?: () => void;
  onFile?: (file: File) => void;
  reading?: boolean;
  skillActive?: boolean;
  onClearSkill?: () => void;
  fileActive?: boolean;
  onClearFile?: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  // After picking a skill the caret belongs in the field, not back on the "@".
  const picked = useRef(false);
  return (
    <div className="flex items-center gap-2">
      {skillActive && onClearSkill ? (
        <button type="button" title="Zrušit dovednost" aria-label="Zrušit dovednost" aria-pressed className={toolButtonClass(true)} onClick={onClearSkill}>
          <AtSign className={TOOL_ICON} aria-hidden="true" />
        </button>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger title="Dovednosti" aria-label="Dovednosti" className={toolButtonClass(false)}>
            <AtSign className={TOOL_ICON} aria-hidden="true" />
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
      )}
      {onFile &&
        (fileActive && onClearFile ? (
          <button type="button" title="Odebrat přiložený soubor" aria-label="Odebrat přiložený soubor" aria-pressed className={toolButtonClass(true)} onClick={onClearFile}>
            <Paperclip className={TOOL_ICON} aria-hidden="true" />
          </button>
        ) : (
          <label
            title={reading ? "Čtu soubor…" : "Přiložit soubor (tematický plán nebo ŠVP)"}
            className={toolButtonClass(!!reading, cn("cursor-pointer focus-within:ring-2 focus-within:ring-ring/40", reading && "pointer-events-none"))}
          >
            {reading ? <Loader2 className={cn(TOOL_ICON, "animate-spin")} aria-hidden="true" /> : <Paperclip className={TOOL_ICON} aria-hidden="true" />}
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
        ))}
    </div>
  );
}
