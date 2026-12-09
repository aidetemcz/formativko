import { useEffect, useState } from "react";
import { Check, Loader2, Pencil, Sparkles, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { invokeAi } from "@/lib/ai";
import { gradeFromClassName } from "@/constants/schoolYear";
import {
  FLOW_MODEL_LABELS,
  flowFromMaterials,
  lessonFlowRequest,
  totalMinutes,
  type FlowPhase,
  type LessonFlow,
} from "@/lib/lessonFlow";
import { useSaveLessonFlow, type LessonDetail } from "@/hooks/usePlanLessons";
import { cn } from "@/lib/utils";

function PhaseEditor({ phase, onChange }: { phase: FlowPhase; onChange: (p: FlowPhase) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-[1fr_6rem]">
      <Input aria-label="Fáze" value={phase.name} onChange={(e) => onChange({ ...phase, name: e.target.value })} />
      <Input
        aria-label="Minuty"
        inputMode="numeric"
        value={String(phase.minutes)}
        onChange={(e) => onChange({ ...phase, minutes: Number(e.target.value.replace(/\D/g, "")) || 0 })}
      />
      <Input
        aria-label="Metoda"
        className="sm:col-span-2"
        placeholder="Metoda"
        value={phase.method}
        onChange={(e) => onChange({ ...phase, method: e.target.value })}
      />
      <Textarea
        aria-label="Učitel"
        placeholder="Co dělá učitel"
        className="min-h-[3.5rem]"
        value={phase.teacher}
        onChange={(e) => onChange({ ...phase, teacher: e.target.value })}
      />
      <Textarea
        aria-label="Žáci"
        placeholder="Co dělají žáci"
        className="min-h-[3.5rem] sm:col-span-1"
        value={phase.pupils}
        onChange={(e) => onChange({ ...phase, pupils: e.target.value })}
      />
    </div>
  );
}

/**
 * Průběh hodiny (prompt 06, zadání v3 kap. 5.5): E-U-R, 5E or Merrill, phase
 * by phase, with where the teacher collects evidence for each criterion.
 * Stored in `lessons.materials.lesson_flow`; the teacher can edit every phase.
 */
/** Soft tints for the phases, in order (tokens `phase-1…3`, repeated for 5E). */
const PHASE_TINTS = [
  { box: "bg-phase-1", text: "text-phase-1-foreground" },
  { box: "bg-phase-2", text: "text-phase-2-foreground" },
  { box: "bg-phase-3", text: "text-phase-3-foreground" },
];

export function LessonFlowCard({ lesson }: { lesson: LessonDetail }) {
  const { toast } = useToast();
  const save = useSaveLessonFlow();
  const saved = flowFromMaterials(lesson.materials);
  const [draft, setDraft] = useState<LessonFlow | null>(null);
  const [asking, setAsking] = useState(false);
  const [minutes, setMinutes] = useState<45 | 90>(saved?.minutes === 90 ? 90 : 45);
  useEffect(() => setDraft(null), [lesson.id]);

  const ready = !!lesson.goal && lesson.criteria.length > 0;
  const flow = draft ?? saved;

  const generate = async () => {
    if (!lesson.goal) return;
    if (saved && !window.confirm("Nahradit současný průběh hodiny novým návrhem?")) return;
    setAsking(true);
    const { data, error } = await invokeAi<{ flow: LessonFlow }>("lesson-flow", {
      body: lessonFlowRequest({
        goal: lesson.goal,
        criteria: lesson.criteria,
        subject: lesson.courses?.subjects?.name ?? "",
        grade: gradeFromClassName(lesson.courses?.classes?.name),
        minutes,
        textbook: lesson.textbook,
      }),
    });
    setAsking(false);
    if (error || !data?.flow) {
      toast({ title: "Průběh hodiny se nepodařilo navrhnout", description: error?.message, variant: "destructive" });
      return;
    }
    save.mutate(
      { lessonId: lesson.id, flow: data.flow },
      { onError: (e) => toast({ title: "Průběh se nepodařilo uložit", description: e.message, variant: "destructive" }) },
    );
  };

  const persist = () =>
    draft &&
    save.mutate(
      { lessonId: lesson.id, flow: draft },
      {
        onSuccess: () => {
          setDraft(null);
          toast({ title: "Průběh hodiny uložen" });
        },
        onError: (e) => toast({ title: "Průběh se nepodařilo uložit", description: e.message, variant: "destructive" }),
      },
    );

  const remove = () => {
    if (!window.confirm("Smazat průběh hodiny?")) return;
    save.mutate({ lessonId: lesson.id, flow: null });
  };

  // A lesson saved from the chat keeps its course even before it has a goal and criterion.
  if (!ready && !saved) {
    return <p className="text-sm text-muted-foreground">Průběh hodiny navrhnete, až bude mít lekce cíl a kritérium. Najdete je dole v části „Cíl a kritérium hodnocení“.</p>;
  }

  const controls = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex gap-1" role="radiogroup" aria-label="Délka hodiny">
        {([45, 90] as const).map((m) => (
          <Button key={m} size="sm" role="radio" aria-checked={minutes === m} variant={minutes === m ? "default" : "outline"} onClick={() => setMinutes(m)}>
            {m === 45 ? "45 min" : "Dvouhodinovka"}
          </Button>
        ))}
      </div>
      <Button size="sm" variant="brand" onClick={generate} disabled={asking || save.isPending}>
        {asking ? <Loader2 className="animate-spin" /> : <Sparkles />}
        {saved ? "Navrhnout znovu" : "Navrhnout průběh hodiny"}
      </Button>
    </div>
  );

  if (!flow) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Tiny navrhne průběh hodiny podle modelu E-U-R, 5E nebo Merrillových principů: fáze s minutami, metodou, kdy sbíráte důkaz ke
          kterému kritériu, na co si dát pozor a na konci propustku.
        </p>
        {controls}
      </div>
    );
  }

  const sum = totalMinutes(flow);
  const editing = !!draft;
  const setPhase = (i: number, p: FlowPhase) => setDraft((d) => (d ? { ...d, phases: d.phases.map((x, j) => (j === i ? p : x)) } : d));

  return (
    <div className="space-y-4">
      {editing ? (
        <ol className="space-y-3">
          {flow.phases.map((p, i) => (
            <li key={i} className="rounded-xl border p-3">
              <PhaseEditor phase={p} onChange={(np) => setPhase(i, np)} />
            </li>
          ))}
        </ol>
      ) : (
        <ol className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(15rem,1fr))]">
          {flow.phases.map((p, i) => {
            const tint = PHASE_TINTS[i % PHASE_TINTS.length];
            return (
              <li key={i} className={cn("flex flex-col gap-2 rounded-2xl p-5", tint.box)}>
                <div className={cn("flex items-baseline justify-between gap-2 text-xs font-semibold uppercase tracking-wider", tint.text)}>
                  <span>{p.name}</span>
                  <span className="normal-case tracking-normal">{p.minutes} min</span>
                </div>
                {p.method && <h3 className="font-semibold leading-snug">{p.method}</h3>}
                {p.pupils && <p className="text-sm leading-relaxed">{p.pupils}</p>}
                {p.teacher && <p className="text-sm leading-relaxed text-muted-foreground">Učitel: {p.teacher}</p>}
                {(p.description || (p.steps?.length ?? 0) > 0 || (p.prompts?.length ?? 0) > 0) && (
                  <details className="text-sm leading-relaxed">
                    <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Jak aktivitu vést</summary>
                    <div className="mt-2 space-y-2">
                      {p.description && <p>{p.description}</p>}
                      {(p.steps?.length ?? 0) > 0 && (
                        <ol className="list-decimal space-y-1 pl-5">
                          {p.steps!.map((x, j) => (
                            <li key={j}>{x}</li>
                          ))}
                        </ol>
                      )}
                      {(p.prompts?.length ?? 0) > 0 && (
                        <ul className="space-y-1 border-l-2 border-border pl-3 text-muted-foreground">
                          {p.prompts!.map((x, j) => (
                            <li key={j}>{x}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </details>
                )}
                {p.evidence.length > 0 && (
                  <p className="mt-auto pt-1 text-xs text-muted-foreground">
                    Důkaz: {p.evidence.map((e) => e.technique).join("; ")}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {flow.why && !editing && (
        <p className="text-sm text-muted-foreground">
          {FLOW_MODEL_LABELS[flow.model] ?? flow.model}: {flow.why}
        </p>
      )}
      <p className={cn("text-xs", sum === flow.minutes ? "text-muted-foreground" : "text-foreground")}>
        Celkem {sum} min{sum !== flow.minutes ? ` z ${flow.minutes} – upravte minuty fází` : ""}.
      </p>

      {flow.materials.length > 0 && (
        <div className="text-sm">
          <p className="text-xs font-medium text-muted-foreground">Pomůcky</p>
          <p>{flow.materials.join(", ")}</p>
        </div>
      )}
      {[
        ["Příprava před hodinou", flow.preparation],
        ["Pro rychlejší žáky", flow.faster],
        ["Pro žáky, kteří potřebují víc podpory", flow.support],
        ["Tipy z praxe", flow.tips],
      ].map(([label, items]) =>
        (items as string[] | undefined)?.length ? (
          <div key={label as string} className="text-sm">
            <p className="text-xs font-medium text-muted-foreground">{label as string}</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              {(items as string[]).map((x, j) => (
                <li key={j}>{x}</li>
              ))}
            </ul>
          </div>
        ) : null,
      )}
      {flow.watch_out.length > 0 && (
        <div className="rounded-lg bg-muted/50 p-3 text-sm">
          <p className="text-xs font-medium text-muted-foreground">Pozor na</p>
          <ul className="mt-1 space-y-1">
            {flow.watch_out.map((w, i) => (
              <li key={i}>
                {w.misconception}
                {w.return_in && <span className="text-muted-foreground"> → vrátit se v: {w.return_in}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {flow.exit_ticket && (
        <p className="text-sm">
          <span className="text-xs font-medium text-muted-foreground">Propustka: </span>
          {flow.exit_ticket}
        </p>
      )}
      {flow.merrill_check.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Kontrola podle Merrillových principů</summary>
          <ul className="mt-1 space-y-0.5">
            {flow.merrill_check.map((m, i) => (
              <li key={i}>
                {m.met ? "✓" : "–"} {m.principle}: <span className="text-muted-foreground">{m.how}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t pt-3">
        {editing ? (
          <>
            <Button size="sm" onClick={persist} disabled={save.isPending}>
              <Check />
              Uložit průběh
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
              <X />
              Zrušit
            </Button>
          </>
        ) : (
          <>
            <Button size="sm" variant="outline" onClick={() => setDraft(structuredClone(flow))}>
              <Pencil />
              Upravit
            </Button>
            {controls}
            <Button size="sm" variant="ghost" onClick={remove} aria-label="Smazat průběh hodiny">
              <Trash2 />
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
