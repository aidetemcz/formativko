import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUp, Loader2, Mic, MicOff, Search, X } from "lucide-react";
import { HitList } from "@/components/buddy/HitList";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useSearchEverything } from "@/hooks/useBuddy";
import { useSpeechRecognition } from "@/hooks/useSpeechRecognition";
import { CONTEXT_LABELS, type BuddyContext } from "@/lib/buddy";
import { getSkill, matchSkills, withSkill, type Skill, type SkillId } from "@/lib/skills";
import { cn } from "@/lib/utils";

function useDebounced(value: string, ms: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

/**
 * The Buddy field (zadání kap. 5.1–5.2): typing shows direct results from the
 * teacher's data, Enter asks Buddy. A context chip names the page the
 * conversation started from and can be removed. With `onSkillChange`, a
 * skill picked from the plus or typed as "@lekce" shows as a chip and goes
 * to Buddy as a mention at the start of the message.
 */
export function BuddyComposer({
  onSend,
  sending,
  context,
  onRemoveContext,
  withSearch,
  hitsPlacement = "above",
  autoFocus,
  placeholder = "Zeptejte se Buddyho nebo hledejte…",
  value: controlled,
  onValueChange,
  minRows = 2,
  tools,
  id,
  variant = "card",
  skill = null,
  onSkillChange,
}: {
  onSend: (text: string) => void;
  sending?: boolean;
  context?: BuddyContext | null;
  onRemoveContext?: () => void;
  withSearch?: boolean;
  /** Where direct results open: above the field (spec) or below it near the top of a page. */
  hitsPlacement?: "above" | "below";
  autoFocus?: boolean;
  placeholder?: string;
  value?: string;
  onValueChange?: (value: string) => void;
  /** Height of the empty field in lines; it grows with the text up to half the screen. */
  minRows?: number;
  /** Extra buttons on the left of the field's bottom row (e.g. attaching a plan). */
  tools?: ReactNode;
  /** Id of the text field, so a quick start can focus it. */
  id?: string;
  /** "outline": no fill, a light violet outline (the welcome page); "card" elsewhere. */
  variant?: "card" | "outline";
  /** The picked skill (dovednost), shown as a chip; sent as "@id …". */
  skill?: SkillId | null;
  /** Turns on picking a skill by typing "@". */
  onSkillChange?: (skill: SkillId | null) => void;
}) {
  const [own, setOwn] = useState("");
  const value = controlled ?? own;
  const setValue = onValueChange ?? setOwn;
  const [focused, setFocused] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  // The field grows with the text, so a longer question stays readable.
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  const query = useDebounced(withSearch ? value : "", 250);
  const { data: hits = [], isFetching } = useSearchEverything(query);
  const speech = useSpeechRecognition((text) => setValue(value ? `${value} ${text}` : text));

  // "@" + letters right before the caret opens the list of skills.
  const [mention, setMention] = useState<{ start: number; query: string } | null>(null);
  const [active, setActive] = useState(0);
  const options = mention ? matchSkills(mention.query) : [];
  const detectMention = (text: string, caret: number) => {
    const m = onSkillChange ? /(?:^|\s)@([a-zA-Z-]*)$/.exec(text.slice(0, caret)) : null;
    setMention(m ? { start: caret - m[1].length - 1, query: m[1] } : null);
    setActive(0);
  };
  const pickSkill = (s: Skill) => {
    if (!s.ready || !mention) return;
    const caret = field.current?.selectionStart ?? value.length;
    setValue((value.slice(0, mention.start) + value.slice(caret)).replace(/^\s+/, ""));
    onSkillChange?.(s.id);
    setMention(null);
    field.current?.focus();
  };
  const picked = getSkill(skill);

  const submit = () => {
    if (!value.trim() || sending) return;
    onSend(withSkill(picked?.id ?? null, value));
    setValue("");
  };

  const showHits = withSearch && focused && !mention && query.trim().length >= 2;

  return (
    <div className="relative">
      {showHits && (hits.length > 0 || isFetching) && (
        <div
          className={cn(
            "absolute inset-x-0 z-20 max-h-80 overflow-y-auto rounded-xl border bg-card py-1 shadow-lg",
            hitsPlacement === "above" ? "bottom-full mb-2" : "top-full mt-2",
          )}
        >
          <p className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-muted-foreground">
            <Search className="h-3.5 w-3.5" />
            {isFetching && hits.length === 0 ? "Hledám…" : "Přímo v aplikaci · Enter se zeptá Buddyho"}
          </p>
          <HitList hits={hits} />
        </div>
      )}
      {mention && options.length > 0 && (
        <ul
          role="listbox"
          aria-label="Dovednosti"
          className={cn(
            "absolute inset-x-0 z-20 max-h-80 overflow-y-auto rounded-xl border bg-card py-1 shadow-lg",
            hitsPlacement === "above" ? "bottom-full mb-2" : "top-full mt-2",
          )}
        >
          {options.map((s, i) => (
            <li
              key={s.id}
              role="option"
              aria-selected={i === active}
              aria-disabled={!s.ready}
              onMouseDown={(e) => {
                e.preventDefault();
                pickSkill(s);
              }}
              className={cn(
                "flex cursor-pointer items-baseline gap-2 px-3 py-2 text-sm",
                i === active && "bg-accent",
                !s.ready && "cursor-default opacity-50",
              )}
            >
              <span className="text-foreground">@{s.id}</span>
              <span className="text-muted-foreground">{s.label}</span>
              {!s.ready && <span className="ml-auto text-xs text-muted-foreground">připravujeme</span>}
            </li>
          ))}
        </ul>
      )}
      <div
        className={cn(
          "rounded-3xl border px-4 pb-3 pt-3",
          // Outline: nothing changes on focus but the caret, and the hint clears.
          variant === "outline" ? "border-primary bg-transparent" : "bg-card shadow-lg shadow-foreground/5 focus-within:ring-2 focus-within:ring-ring/30",
        )}
      >
        {picked && (
          <span className="mb-2 mr-2 inline-flex max-w-full items-center gap-1.5 rounded-full bg-primary px-2.5 py-0.5 text-xs text-primary-foreground">
            <span className="truncate">@{picked.id} · {picked.label}</span>
            {onSkillChange && (
              <button type="button" aria-label="Zrušit dovednost" onClick={() => onSkillChange(null)} className="rounded-full hover:bg-primary-foreground/10">
                <X className="h-3 w-3" />
              </button>
            )}
          </span>
        )}
        {context && (
          <span className="mb-2 inline-flex max-w-full items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-0.5 text-xs text-brand-strong">
            <span className="truncate">
              {CONTEXT_LABELS[context.kind]}: {context.label}
            </span>
            {onRemoveContext && (
              <button type="button" aria-label="Odebrat kontext" onClick={onRemoveContext} className="rounded-full hover:bg-brand/10">
                <X className="h-3 w-3" />
              </button>
            )}
          </span>
        )}
        <Textarea
          id={id}
          aria-label="Dotaz pro Buddyho"
          autoFocus={autoFocus}
          ref={field}
          rows={minRows}
          placeholder={placeholder}
          className={cn(
            "max-h-[50vh] min-h-0 w-full resize-none overflow-y-auto border-0 bg-transparent p-1 text-base leading-relaxed shadow-none focus-visible:ring-0 focus-visible:ring-offset-0",
            variant === "outline" && "focus:placeholder:text-transparent",
          )}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            detectMention(e.target.value, e.target.selectionStart ?? e.target.value.length);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() =>
            setTimeout(() => {
              setFocused(false);
              setMention(null);
            }, 150)
          }
          onKeyDown={(e) => {
            if (mention && options.length > 0) {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => (a + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length);
                return;
              }
              if (e.key === "Enter" || e.key === "Tab") {
                e.preventDefault();
                pickSkill(options[active]);
                return;
              }
              if (e.key === "Escape") {
                e.preventDefault();
                setMention(null);
                return;
              }
            }
            // Backspace in an empty field takes the skill away.
            if (e.key === "Backspace" && !value && picked && onSkillChange) {
              onSkillChange(null);
              return;
            }
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <div className="mt-1 flex items-center gap-1">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1 text-muted-foreground">{tools}</div>
          {speech.supported && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              title={speech.listening ? "Zastavit diktování" : "Diktovat"}
              aria-label={speech.listening ? "Zastavit diktování" : "Diktovat"}
              className={cn("rounded-full text-muted-foreground", speech.listening && "text-brand")}
              onClick={speech.listening ? speech.stop : speech.start}
            >
              {speech.listening ? <MicOff /> : <Mic />}
            </Button>
          )}
          <Button
            type="button"
            size="icon"
            className="rounded-full"
            title="Zeptat se Buddyho"
            aria-label="Zeptat se Buddyho"
            disabled={!value.trim() || sending}
            onClick={submit}
          >
            {sending ? <Loader2 className="animate-spin" /> : <ArrowUp />}
          </Button>
        </div>
      </div>
    </div>
  );
}
