import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { usePageTitle } from "@/hooks/usePageTitle";
import { describeAuthError } from "@/lib/authErrors";
import { AUTH_BUTTON, AUTH_BUTTON_ROW, AUTH_LINK, AuthField, AuthShell } from "@/components/auth/AuthShell";

type Mode = "login" | "signup" | "forgot";

const TITLES: Record<Mode, string> = {
  login: "Přihlaste se do svého účtu",
  signup: "Vytvořte si účet",
  forgot: "Zapomenuté heslo",
};

/** Where the reset e-mail leads; the URL must be listed in Supabase Auth → URL Configuration. */
export const NEW_PASSWORD_PATH = "nove-heslo";

export default function Login() {
  usePageTitle("Přihlášení");
  const [params] = useSearchParams();
  const [mode, setMode] = useState<Mode>(params.has("zapomenute") ? "forgot" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const navigate = useNavigate();
  const { toast } = useToast();
  const base = window.location.origin + import.meta.env.BASE_URL;

  const switchTo = (next: Mode) => {
    setMode(next);
    setSent(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: base + NEW_PASSWORD_PATH });
        if (error) throw error;
        setSent(true);
      } else if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { first_name: firstName, last_name: lastName },
            // BASE_URL keeps this correct if the app is ever served from a
            // subpath again; on Vercel it resolves to the domain root
            emailRedirectTo: base,
          },
        });
        if (error) throw error;
        toast({ title: "Účet vytvořen", description: "Zkontrolujte svůj e-mail pro potvrzení registrace." });
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        navigate("/");
      }
    } catch (error: unknown) {
      toast({
        title: "Chyba",
        description: describeAuthError(error instanceof Error ? error.message : undefined, mode === "signup"),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title={TITLES[mode]}
      note={
        mode === "signup"
          ? "Registrace je zatím otevřená jen pro pozvané učitele."
          : mode === "forgot"
            ? "Pošleme vám e-mail s odkazem, přes který si nastavíte nové heslo."
            : undefined
      }
    >
      {mode === "forgot" && sent ? (
        <p className="text-p text-auth-foreground" role="status">
          Pokud u nás účet s e-mailem {email} existuje, odkaz na nové heslo už je na cestě. Podívejte se i do složky s nevyžádanou poštou.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "signup" && (
            <div className="grid grid-cols-2 gap-3">
              <AuthField id="firstName" label="Jméno" value={firstName} onChange={setFirstName} />
              <AuthField id="lastName" label="Příjmení" value={lastName} onChange={setLastName} />
            </div>
          )}
          <AuthField id="email" label="E-mail" type="email" autoComplete="email" value={email} onChange={setEmail} />
          {mode !== "forgot" && (
            <AuthField
              id="password"
              label="Heslo"
              type="password"
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              value={password}
              onChange={setPassword}
              minLength={6}
            />
          )}
          <div className={AUTH_BUTTON_ROW}>
            <Button type="submit" size="lg" className={AUTH_BUTTON} disabled={loading}>
              {loading ? "Načítání..." : mode === "signup" ? "Registrovat se" : mode === "forgot" ? "Poslat odkaz" : "Přihlásit se"}
            </Button>
          </div>
        </form>
      )}

      <div className="space-y-1 text-p text-auth-muted">
        {mode === "login" ? (
          <>
            <p>
              Nemáte účet?{" "}
              <button type="button" onClick={() => switchTo("signup")} className={AUTH_LINK}>
                Registrovat se
              </button>
            </p>
            <p>
              <button type="button" onClick={() => switchTo("forgot")} className={AUTH_LINK}>
                Zapomenuté heslo
              </button>
            </p>
          </>
        ) : (
          <p>
            {mode === "signup" ? "Už máte účet? " : ""}
            <button type="button" onClick={() => switchTo("login")} className={AUTH_LINK}>
              {mode === "signup" ? "Přihlásit se" : "Zpět na přihlášení"}
            </button>
          </p>
        )}
      </div>
    </AuthShell>
  );
}
