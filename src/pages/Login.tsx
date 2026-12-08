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
import { describeAuthError } from "@/lib/authErrors";

export default function Login() {
  usePageTitle("Přihlášení");
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [loading, setLoading] = useState(false);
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
      {/* Tiny Crew 7.0: the flower with the creatures under it (Figma assets). */}
      <img
        src={crewImage}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 right-0 hidden h-[88vh] max-w-[62vw] translate-x-[2%] translate-y-[14%] select-none object-contain object-right-bottom lg:block"
      />
      {/* Left third, in the middle; the illustration sits at the bottom right. */}
      <div className="relative z-10 flex min-h-screen w-full items-center justify-center p-6 lg:w-1/3">
        <div className="w-full max-w-sm space-y-8">
          <div className="space-y-3">
            <h1>
              <TinyLogo className="h-10 w-auto" fill="fill-auth-foreground" />
            </h1>
            <p className="text-h4 text-auth-muted">{isSignUp ? "Vytvořte si účet" : "Přihlaste se do svého účtu"}</p>
            {isSignUp && <p className="text-small font-normal text-auth-muted">Registrace je zatím otevřená jen pro pozvané učitele.</p>}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {isSignUp && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="firstName" className="text-small text-auth-muted">Jméno</Label>
                  <Input id="firstName" className="rounded-full border-auth-border bg-transparent px-5 text-p text-auth-foreground placeholder:text-auth-foreground/50 focus-visible:border-auth-accent focus-visible:ring-auth-accent/40" value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="lastName" className="text-small text-auth-muted">Příjmení</Label>
                  <Input id="lastName" className="rounded-full border-auth-border bg-transparent px-5 text-p text-auth-foreground placeholder:text-auth-foreground/50 focus-visible:border-auth-accent focus-visible:ring-auth-accent/40" value={lastName} onChange={(e) => setLastName(e.target.value)} required />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-small text-auth-muted">E-mail</Label>
              <Input id="email" type="email" autoComplete="email" className="rounded-full border-auth-border bg-transparent px-5 text-p text-auth-foreground placeholder:text-auth-foreground/50 focus-visible:border-auth-accent focus-visible:ring-auth-accent/40 h-12" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password" className="text-small text-auth-muted">Heslo</Label>
              <Input
                id="password"
                type="password"
                autoComplete={isSignUp ? "new-password" : "current-password"}
                className="rounded-full border-auth-border bg-transparent px-5 text-p text-auth-foreground placeholder:text-auth-foreground/50 focus-visible:border-auth-accent focus-visible:ring-auth-accent/40 h-12"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
              />
            </div>

            <Button type="submit" size="lg" className="mt-2 h-12 w-full bg-auth-accent text-p font-medium text-auth-accent-foreground shadow-none hover:bg-auth-accent/90" disabled={loading}>
              {loading ? "Načítání..." : isSignUp ? "Registrovat se" : "Přihlásit se"}
            </Button>
          </form>

          <p className="text-p text-auth-muted">
            {isSignUp ? "Už máte účet?" : "Nemáte účet?"}{" "}
            <button type="button" onClick={() => setIsSignUp(!isSignUp)} className="font-bold text-auth-accent underline-offset-4 hover:underline">
              {isSignUp ? "Přihlásit se" : "Registrovat se"}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
