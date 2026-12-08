import { useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EyeIcon } from "@/components/shared/EyeIcon";
import { TinyLogo } from "@/components/shared/TinyLogo";
import { useAutofillPreview, PREVIEW_SCALE } from "@/hooks/useAutofillPreview";
import { cn } from "@/lib/utils";
import crewImage from "@/assets/login/tiny-crew.svg";

/** One look for every field on the sign-in pages: an outlined pill, text in the P style. */
export const AUTH_FIELD =
  "h-12 rounded-full border-auth-border bg-transparent px-5 text-p md:text-p text-auth-foreground placeholder:text-auth-foreground/50 focus-visible:border-auth-accent focus-visible:ring-auth-accent/40";
export const AUTH_LABEL = "text-p font-normal text-auth-muted";
export const AUTH_BUTTON = "h-12 bg-auth-accent px-8 text-p font-medium text-auth-accent-foreground shadow-none hover:bg-auth-accent/90";
/**
 * The button sits in this wrapper: the form's `space-y-4` would override a
 * margin on the button itself, so the extra gap above it is padding here.
 */
export const AUTH_BUTTON_ROW = "pt-4";
export const AUTH_LINK = "text-auth-accent underline-offset-4 hover:underline";

/**
 * The sign-in pages (Figma Tiny 2.0, dark): logo with the "Formativní modul"
 * pill, a title in H4, the form from 10vw on the left, and Tiny Crew 7.0 at
 * the bottom right (its SVG animates blinking eyes and drifting fireflies).
 */
export function AuthShell({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-auth text-auth-foreground">
      <img
        src={crewImage}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 right-[5vw] hidden h-[88vh] max-w-[58vw] translate-y-[14%] select-none object-contain object-right-bottom lg:block"
      />
      <div className="relative z-10 flex min-h-screen w-full items-center justify-center p-6 lg:w-auto lg:justify-start lg:pl-[10vw]">
        <div className="w-full max-w-sm space-y-8">
          <div className="space-y-3">
            <h1 className="flex items-start gap-3">
              <TinyLogo className="h-14 w-auto" fill="fill-auth-accent" />
              {/* As tall as the "n" of the logo (y 76.1–200.05 of 259.84 in a 3.5rem logo) and level with it. */}
              <span className="mt-[1.025rem] flex h-[1.67rem] items-center rounded-full bg-auth-accent px-3 text-p font-normal leading-none text-auth-accent-foreground">
                Formativní modul
              </span>
            </h1>
            <p className="text-h4 text-auth-muted">{title}</p>
            {note && <p className="text-small font-normal text-auth-muted">{note}</p>}
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

/** A labelled field; e-mail and password ones follow Chrome's autofill preview (useAutofillPreview). */
export function AuthField({
  id,
  label,
  type = "text",
  autoComplete,
  value,
  onChange,
  minLength,
}: {
  id: string;
  label: string;
  type?: "text" | "email" | "password";
  autoComplete?: string;
  value: string;
  onChange: (v: string) => void;
  minLength?: number;
}) {
  const autofill = useAutofillPreview();
  const [show, setShow] = useState(false);
  const password = type === "password";
  return (
    // flow-root keeps the preview margin (useAutofillPreview) from collapsing away.
    <div className="flow-root space-y-1.5">
      <Label htmlFor={id} className={AUTH_LABEL}>
        {label}
      </Label>
      <div className="relative flow-root">
        <Input
          id={id}
          type={password && show ? "text" : type}
          autoComplete={autoComplete}
          className={cn(
            AUTH_FIELD,
            autofill.previewed && PREVIEW_SCALE,
            password && (autofill.previewed ? "pr-[2.6667rem]" : "pr-12"),
          )}
          onAnimationStart={autofill.onAnimationStart}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required
          minLength={minLength}
        />
        {password && (
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            aria-label={show ? "Skrýt heslo" : "Zobrazit heslo"}
            aria-pressed={show}
            className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-auth-muted hover:text-auth-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-auth-accent/40"
          >
            <EyeIcon off={show} className="h-5 w-5" />
          </button>
        )}
      </div>
    </div>
  );
}
