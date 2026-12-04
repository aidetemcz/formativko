import { useEffect, useState } from "react";
import { Check, Loader2, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useUpdateStudent, type Student } from "@/hooks/useStudents";
import {
  MAX_SUPPORT_GROUPS,
  SUPPORT_GROUPS,
  SUPPORT_LEVELS,
  TASK_APPROACHES,
  supportGroupLabel,
} from "@/constants/supportNeeds";

interface Draft {
  support_groups: string[];
  support_level: number | null;
  gifted: boolean;
  task_approach: string | null;
}

/**
 * Potřeby ve výuce (zadání v3 kap. 5.7): group of the Katalog PO (at most
 * two), level of support, giftedness and a default estimate of how the pupil
 * meets a task. No diagnoses. Only the codes go to AI, under the nickname.
 */
export function StudentNeedsCard({ student }: { student: Student }) {
  const { toast } = useToast();
  const update = useUpdateStudent();
  const saved: Draft = {
    support_groups: student.support_groups ?? [],
    support_level: student.support_level ?? null,
    gifted: !!student.gifted,
    task_approach: student.task_approach ?? null,
  };
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft>(saved);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setDraft(saved), [student]);

  const toggleGroup = (code: string) =>
    setDraft((d) => {
      if (d.support_groups.includes(code)) return { ...d, support_groups: d.support_groups.filter((g) => g !== code) };
      if (d.support_groups.length >= MAX_SUPPORT_GROUPS) return d;
      return { ...d, support_groups: [...d.support_groups, code] };
    });

  const save = async () => {
    try {
      await update.mutateAsync({ id: student.id, ...draft });
      setEditing(false);
      toast({ title: "Potřeby uloženy" });
    } catch (e) {
      toast({ title: "Nepodařilo se uložit", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  if (!editing) {
    const empty = saved.support_groups.length === 0 && !saved.support_level && !saved.gifted && !saved.task_approach;
    return (
      <div className="space-y-2 text-sm">
        {empty ? (
          <p className="text-muted-foreground">Zatím nevyplněno.</p>
        ) : (
          <dl className="space-y-1.5">
            {saved.support_groups.length > 0 && (
              <div>
                <dt className="text-xs text-muted-foreground">Skupina podpůrných opatření</dt>
                <dd className="flex flex-wrap gap-1">
                  {saved.support_groups.map((g) => (
                    <Badge key={g} variant="secondary">
                      {supportGroupLabel(g)}
                    </Badge>
                  ))}
                </dd>
              </div>
            )}
            {saved.support_level && (
              <div>
                <dt className="text-xs text-muted-foreground">Stupeň podpory</dt>
                <dd>{saved.support_level}</dd>
              </div>
            )}
            {saved.gifted && <dd>Nadaný žák</dd>}
            {saved.task_approach && (
              <div>
                <dt className="text-xs text-muted-foreground">Přístup k úkolům (výchozí odhad)</dt>
                <dd>{TASK_APPROACHES.find((a) => a.code === saved.task_approach)?.label}</dd>
              </div>
            )}
          </dl>
        )}
        <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
          <Pencil />
          {empty ? "Vyplnit" : "Upravit"}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-sm">
      <p className="rounded-lg bg-muted/60 px-3 py-2 text-muted-foreground">
        Stačí skupina a stupeň podpory z doporučení ŠPZ, diagnózu sem nepište. AI uvidí jen kód skupiny, stupeň a přístup k
        úkolům, a to pod přezdívkou.
      </p>
      <div>
        <p className="mb-1.5 font-medium">
          Skupina podpůrných opatření <span className="font-normal text-muted-foreground">(nejvýš dvě)</span>
        </p>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {SUPPORT_GROUPS.map((g) => {
            const on = draft.support_groups.includes(g.code);
            return (
              <label key={g.code} className="flex items-start gap-2">
                <Checkbox
                  checked={on}
                  disabled={!on && draft.support_groups.length >= MAX_SUPPORT_GROUPS}
                  onCheckedChange={() => toggleGroup(g.code)}
                  className="mt-0.5"
                />
                {g.label}
              </label>
            );
          })}
        </div>
      </div>
      <div>
        <p className="mb-1.5 font-medium">Stupeň podpory</p>
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Stupeň podpory">
          <Button
            size="sm"
            role="radio"
            aria-checked={draft.support_level === null}
            variant={draft.support_level === null ? "default" : "outline"}
            onClick={() => setDraft((d) => ({ ...d, support_level: null }))}
          >
            Bez
          </Button>
          {SUPPORT_LEVELS.map((l) => (
            <Button
              key={l}
              size="sm"
              role="radio"
              aria-checked={draft.support_level === l}
              variant={draft.support_level === l ? "default" : "outline"}
              onClick={() => setDraft((d) => ({ ...d, support_level: l }))}
            >
              {l}
            </Button>
          ))}
        </div>
      </div>
      <label className="flex items-center gap-2">
        <Checkbox checked={draft.gifted} onCheckedChange={(v) => setDraft((d) => ({ ...d, gifted: v === true }))} />
        Nadaný žák
      </label>
      <div>
        <Label className="mb-1.5 block">Přístup k úkolům</Label>
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Přístup k úkolům">
          {TASK_APPROACHES.map((a) => (
            <Button
              key={a.code}
              size="sm"
              role="radio"
              aria-checked={draft.task_approach === a.code}
              variant={draft.task_approach === a.code ? "default" : "outline"}
              onClick={() => setDraft((d) => ({ ...d, task_approach: d.task_approach === a.code ? null : a.code }))}
            >
              {a.label}
            </Button>
          ))}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">Výchozí odhad. Sebedůvěra se váže k úkolu, ne k dítěti. Žák ho nikde nevidí.</p>
      </div>
      <div className="flex gap-2">
        <Button size="sm" onClick={save} disabled={update.isPending}>
          {update.isPending ? <Loader2 className="animate-spin" /> : <Check />}
          Uložit
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
          Zrušit
        </Button>
      </div>
    </div>
  );
}
