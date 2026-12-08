import { useRef } from "react";
import { Loader2, Paperclip, Plus } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PLAN_FILE_TYPES } from "@/hooks/usePlanAttachment";
import { SKILLS, type SkillId } from "@/lib/skills";
import { cn } from "@/lib/utils";

/**
 * The plus in Buddy's field: the skills (also typed as @lekce…) and, when the
 * page handles files, attaching a thematic plan or ŠVP.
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
  // After picking a skill the caret belongs in the field, not back on the plus.
  const picked = useRef(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          title="Dovednosti a přílohy"
          aria-label="Dovednosti a přílohy"
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-full bg-sidebar-foreground text-sidebar transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
            reading && "pointer-events-none opacity-60",
          )}
        >
          {reading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-5 w-5" aria-hidden="true" />}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          side="bottom"
          className="w-96"
          onCloseAutoFocus={(e) => {
            if (picked.current) {
              e.preventDefault();
              onPicked?.();
            }
            picked.current = false;
          }}
        >
          <DropdownMenuLabel className="text-xs font-semibold uppercase tracking-wider text-subtle">Dovednosti</DropdownMenuLabel>
          {SKILLS.map((s) => (
            <DropdownMenuItem key={s.id} disabled={!s.ready} onSelect={() => {
                picked.current = true;
                onPick(s.id);
              }} className="flex-col items-start gap-0.5 py-2">
              <span className="flex w-full items-baseline gap-2">
                <span className="text-foreground">{s.label}</span>
                <span className="whitespace-nowrap text-xs text-subtle">@{s.id}</span>
                {!s.ready && <span className="ml-auto whitespace-nowrap text-xs text-muted-foreground">připravujeme</span>}
              </span>
              <span className="text-xs text-muted-foreground">{s.hint}</span>
            </DropdownMenuItem>
          ))}
          {onFile && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => input.current?.click()}>
                <Paperclip className="h-4 w-4" />
                Přiložit tematický plán nebo ŠVP
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {onFile && (
        <input
          ref={input}
          type="file"
          className="hidden"
          accept={PLAN_FILE_TYPES}
          aria-label="Přiložit tematický plán nebo ŠVP"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFile(f);
            e.target.value = "";
          }}
        />
      )}
    </>
  );
}
