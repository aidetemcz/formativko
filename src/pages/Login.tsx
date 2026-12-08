import { TinyLogo } from "@/components/shared/TinyLogo";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { usePageTitle } from "@/hooks/usePageTitle";
import crewImage from "@/assets/login/tiny-crew.svg";
import { EyeIcon } from "@/components/shared/EyeIcon";
import { cn } from "@/lib/utils";
import { PREVIEW_SCALE, useAutofillPreview } from "@/hooks/useAutofillPreview";
import { describeAuthError } from "@/lib/authErrors";

/** One look for every field on the sign-in page: an outlined pill, text in the P style. */
const FIELD =
  "h-12 rounded-full border-auth-border bg-transparent px-5 text-p md:text-p text-auth-foreground placeholder:text-auth-foreground/50 focus-visible:border-auth-accent focus-visible:ring-auth-accent/40";

export default function Login() {
  usePageTitle("Přihlášení");
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const autofill = useAutofillPreview();
  const field = cn(FIELD, autofill.previewed && PREVIEW_SCALE);
  const navigate = useNavigate();
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (isSignUp) {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { first_name: firstName, last_name: lastName },
            // BASE_URL keeps this correct if the app is ever served from a
            // subpath again; on Vercel it resolves to the domain root
            emailRedirectTo: window.location.origin + import.meta.env.BASE_URL,
          },
        });
        if (error) throw error;
        toast({
          title: "Účet vytvořen",
          description: "Zkontrolujte svůj e-mail pro potvrzení registrace.",
        });
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
        navigate("/");
      }
    } catch (error: any) {
      toast({
        title: "Chyba",
        description: describeAuthError(error?.message, isSignUp),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-auth text-auth-foreground">
      {/* Tiny Crew 7.0: the flower with the creatures under it (Figma assets); the SVG itself animates blinking eyes and drifting fireflies. */}
      <img
        src={crewImage}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 right-[5vw] hidden h-[88vh] max-w-[58vw] translate-y-[14%] select-none object-contain object-right-bottom lg:block"
      />
      {/* Left third, in the middle; the illustration sits at the bottom right. */}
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
            <p className="text-h4 text-auth-muted">{isSignUp ? "Vytvořte si účet" : "Přihlaste se do svého účtu"}</p>
            {isSignUp && <p className="text-small font-normal text-auth-muted">Registrace je zatím otevřená jen pro pozvané učitele.</p>}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {isSignUp && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="firstName" className="text-p font-normal text-auth-muted">Jméno</Label>
                  <Input id="firstName" className={FIELD} value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="lastName" className="text-p font-normal text-auth-muted">Příjmení</Label>
                  <Input id="lastName" className={FIELD} value={lastName} onChange={(e) => setLastName(e.target.value)} required />
                </div>
              </div>
            )}

            {/* flow-root keeps the preview margin (useAutofillPreview) from collapsing away. */}
            <div className="flow-root space-y-1.5">
              <Label htmlFor="email" className="text-p font-normal text-auth-muted">E-mail</Label>
              <Input id="email" type="email" autoComplete="email" className={field} onAnimationStart={autofill.onAnimationStart} value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password" className="text-p font-normal text-auth-muted">Heslo</Label>
              <div className="relative flow-root">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={isSignUp ? "new-password" : "current-password"}
                  className={cn(field, autofill.previewed ? "pr-[2.6667rem]" : "pr-12")}
                  onAnimationStart={autofill.onAnimationStart}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Skrýt heslo" : "Zobrazit heslo"}
                  aria-pressed={showPassword}
                  className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-auth-muted hover:text-auth-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-auth-accent/40"
                >
                  <EyeIcon off={showPassword} className="h-5 w-5" />
                </button>
              </div>
            </div>

            <Button type="submit" size="lg" className="mt-2 h-12 bg-auth-accent px-8 text-p font-medium text-auth-accent-foreground shadow-none hover:bg-auth-accent/90" disabled={loading}>
              {loading ? "Načítání..." : isSignUp ? "Registrovat se" : "Přihlásit se"}
            </Button>
          </form>

          <p className="text-p text-auth-muted">
            {isSignUp ? "Už máte účet?" : "Nemáte účet?"}{" "}
            <button type="button" onClick={() => setIsSignUp(!isSignUp)} className="text-auth-accent underline-offset-4 hover:underline">
              {isSignUp ? "Přihlásit se" : "Registrovat se"}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
