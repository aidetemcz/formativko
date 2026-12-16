import { useState } from "react";
import { AlertCircle, Check, Loader2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useToast } from "@/hooks/use-toast";
import { useStudents, useUpdateStudent, type Student } from "@/hooks/useStudents";
import { NEEDS_HINT, TASK_APPROACHES } from "@/constants/supportNeeds";
import { invokeAi } from "@/lib/ai";
import { diagnosisTerms, NEEDS_GUIDANCE, type NeedsCheck } from "@/lib/needsCheck";
import { depseudonymizeAll, pseudonymize } from "@/lib/pseudonym";

/**
 * Potřeby ve výuce (teacher's decision 11. 12. 2026): one field with what
 * helps the pupil in lessons, in the teacher's words. Before saving, the text
 * is checked for diagnoses (obvious words here, the rest by a small model in
 * api/check-needs, pseudonymised); a refused text comes back with what to
 * change and, when possible, a rewrite.
 */
export function StudentNeedsCard({ student }: { student: Student }) {
  const { toast } = useToast();
  const update = useUpdateStudent();
  const { data: pupils = [] } = useStudents();
  const saved = student.needs_text ?? "";
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(saved);
  const [checking, setChecking] = useState(false);
  const [refused, setRefused] = useState<NeedsCheck | null>(null);

  const open = () => {
    setText(saved);
    setRefused(null);
    setEditing(true);
  };

  const save = async () => {
    const value = text.trim();
    setRefused(null);
    if (value) {
      const terms = diagnosisTerms(value);
      if (terms.length) {
        setRefused({ ok: false, problem: `Text obsahuje diagnózu nebo zdravotní údaj (${terms.join(", ")}). Ty do profilu nepatří.`, guidance: NEEDS_GUIDANCE, suggestion: "" });
        return;
      }
      setChecking(true);
      const { data, error } = await invokeAi<NeedsCheck & { error?: string }>("check-needs", { body: { text: pseudonymize(value, pupils) } });
      setChecking(false);
      if (error || data?.error || !data) {
        const why = data?.error || error?.message;
        toast({ title: "Text se nepodařilo zkontrolovat", description: `Zkuste to prosím za chvíli znovu.${why ? ` (${why})` : ""}`, variant: "destructive" });
        return;
      }
      if (!data.ok) {
        setRefused({ ...data, suggestion: depseudonymizeAll(data.suggestion, pupils) });
        return;
      }
    }
    try {
      await update.mutateAsync({ id: student.id, needs_text: value });
      setEditing(false);
      toast({ title: "Potřeby uloženy" });
    } catch (e) {
      toast({ title: "Nepodařilo se uložit", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  if (!editing) {
    // A box like a field with a pencil on the right, so it reads as something to rewrite.
    return (
      <div className="flex items-center gap-3 rounded-xl border border-input bg-background/50 py-2.5 pl-3.5 pr-1.5 text-sm">
        <button type="button" onClick={open} className="min-w-0 flex-1 cursor-text whitespace-pre-line text-left">
          {saved || <span className="text-muted-foreground">Napište, co žákovi ve výuce pomáhá…</span>}
        </button>
        <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" aria-label="Upravit potřeby ve výuce" title="Upravit" onClick={open}>
          <Pencil />
        </Button>
      </div>
    );
  }

  const busy = checking || update.isPending;
  return (
    <div className="space-y-3 text-sm">
      <Textarea
        aria-label="Potřeby ve výuce"
        autoFocus
        placeholder="Např. Při sčítání potřebuje více času."
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setRefused(null);
        }}
      />
      <p className="text-muted-foreground">{NEEDS_HINT}</p>
      {refused && (
        <div role="alert" className="space-y-2 rounded-lg border border-primary/60 px-3 py-2">
          <p className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span>
              {refused.problem} {refused.guidance}
            </span>
          </p>
          {refused.suggestion && (
            <div className="space-y-1.5">
              <p className="text-muted-foreground">Návrh: {refused.suggestion}</p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setText(refused.suggestion);
                  setRefused(null);
                }}
              >
                Použít návrh
              </Button>
            </div>
          )}
        </div>
      )}
      <div className="flex gap-2">
        <Button size="sm" onClick={save} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <Check />}
          {checking ? "Kontroluji…" : "Uložit"}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
          Zrušit
        </Button>
      </div>
    </div>
  );
}

/**
 * The single choice right in the profile (teacher's decision 11. 12. 2026):
 * three groups — more support, standard (also when nothing is picked) and
 * a welcome challenge. Saved on a click.
 */
export function PupilChallengeChoice({ student }: { student: Student }) {
  const { toast } = useToast();
  const update = useUpdateStudent();
  const current = TASK_APPROACHES.some((a) => a.code === student.task_approach) ? student.task_approach : "bezna_podpora";
  const pick = (code: string) =>
    code !== current &&
    update.mutate(
      { id: student.id, task_approach: code },
      { onError: (e) => toast({ title: "Nepodařilo se uložit", description: e.message, variant: "destructive" }) },
    );
  return (
    <RadioGroup value={current} onValueChange={pick} disabled={update.isPending} aria-label="Podpora ve výuce" className="flex flex-wrap gap-x-6 gap-y-2">
      {TASK_APPROACHES.map((a) => (
        <label key={a.code} className="flex cursor-pointer items-center gap-2 text-sm">
          <RadioGroupItem value={a.code} />
          {a.label}
        </label>
      ))}
    </RadioGroup>
  );
}
