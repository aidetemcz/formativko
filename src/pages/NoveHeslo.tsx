import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { usePageTitle } from "@/hooks/usePageTitle";
import { AUTH_BUTTON, AUTH_BUTTON_ROW, AUTH_LINK, AuthField, AuthShell } from "@/components/auth/AuthShell";

/**
 * The page the reset e-mail leads to. Supabase signs the teacher in from the
 * link (a recovery session); here they choose the new password.
 */
export default function NoveHeslo() {
  usePageTitle("Nové heslo");
  const navigate = useNavigate();
  const { toast } = useToast();
  const [ready, setReady] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || session) setReady(true);
    });
    // The link's session may already be in place; give the client a moment to read the URL.
    const t = setTimeout(async () => {
      const { data: s } = await supabase.auth.getSession();
      setReady((r) => r ?? !!s.session);
    }, 1500);
    return () => {
      data.subscription.unsubscribe();
      clearTimeout(t);
    };
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== again) {
      toast({ title: "Hesla se neshodují", description: "Napište prosím obě hesla stejně.", variant: "destructive" });
      return;
    }
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (error) {
      toast({ title: "Heslo se nepodařilo uložit", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Heslo je změněné" });
    navigate("/");
  };

  return (
    <AuthShell title="Nastavte si nové heslo">
      {ready === false ? (
        <p className="text-p text-auth-foreground" role="status">
          Odkaz už neplatí nebo byl použitý.{" "}
          <Link to="/login?zapomenute=1" className={AUTH_LINK}>
            Požádejte o nový
          </Link>
          .
        </p>
      ) : (
        <form onSubmit={save} className="space-y-4">
          <AuthField id="new-password" label="Nové heslo" type="password" autoComplete="new-password" value={password} onChange={setPassword} minLength={6} />
          <AuthField id="new-password-again" label="Nové heslo znovu" type="password" autoComplete="new-password" value={again} onChange={setAgain} minLength={6} />
          <div className={AUTH_BUTTON_ROW}>
            <Button type="submit" size="lg" className={AUTH_BUTTON} disabled={saving || ready === null}>
              {saving ? "Ukládám…" : "Uložit heslo"}
            </Button>
          </div>
        </form>
      )}
    </AuthShell>
  );
}
