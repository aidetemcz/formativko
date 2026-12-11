import { Fragment, useEffect, useState } from "react";
import { Check, Loader2, Pencil, Sparkles, X } from "lucide-react";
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

/** One phase while editing: only the fields, under a small heading with the phase's name. */
function PhaseEditor({ phase, onChange }: { phase: FlowPhase; onChange: (p: FlowPhase) => void }) {
  const label = "mb-1.5 block text-sm text-muted-foreground";
  return (
    <div className="space-y-4">
      <h3 className="text-small uppercase tracking-[0.12em] text-muted-foreground">{phase.name}</h3>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_7rem]">
        <label className="block">
          <span className={label}>Aktivita</span>
          <Input value={phase.method} onChange={(e) => onChange({ ...phase, method: e.target.value })} />
        </label>
        <label className="block">
          <span className={label}>Minuty</span>
          <Input
            inputMode="numeric"
            value={String(phase.minutes)}
            onChange={(e) => onChange({ ...phase, minutes: Number(e.target.value.replace(/\D/g, "")) || 0 })}
          />
        </label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className={label}>Co dělá vyučující</span>
          <Textarea className="min-h-0" rows={2} value={phase.teacher} onChange={(e) => onChange({ ...phase, teacher: e.target.value })} />
        </label>
        <label className="block">
          <span className={label}>Co dělají žáci</span>
          <Textarea className="min-h-0" rows={2} value={phase.pupils} onChange={(e) => onChange({ ...phase, pupils: e.target.value })} />
        </label>
      </div>
      {phase.description !== undefined && (
        <label className="block">
          <span className={label}>Jak aktivitu vést</span>
          <Textarea className="min-h-0" rows={2} value={phase.description} onChange={(e) => onChange({ ...phase, description: e.target.value })} />
        </label>
      )}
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

/** One colour per phase name, in order of appearance (two E-U-R "Evokace" activities share one). */
function phaseTints(flow: Pick<LessonFlow, "phases">) {
  const order: string[] = [];
  for (const p of flow.phases) if (!order.includes(p.name)) order.push(p.name);
  return (name: string) => PHASE_TINTS[Math.max(0, order.indexOf(name)) % PHASE_TINTS.length];
}

function PhasePill({ name, tint }: { name: string; tint: (typeof PHASE_TINTS)[number] }) {
  return (
    <span className={cn("inline-block rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold uppercase tracking-wider", tint.box, tint.text)}>{name}</span>
  );
}

/**
 * The course of the lesson as in the chat's write-up (variant B of the
 * teacher's Claude Design canvas, 11. 12. 2026): a table of time, phase,
 * teacher and pupils; the activities described by phase below it; materials,
 * preparation and adjustments in three columns at the end.
 */
function FlowTable({ flow }: { flow: LessonFlow }) {
  const tintOf = phaseTints(flow);
  let t = 0;
  const times = flow.phases.map((p) => {
    const from = t;
    t += Number(p.minutes) || 0;
    return `${from}–${t} min`;
  });
  const cell = "border-b border-border/40 px-3 py-4 align-top";
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem] border-collapse text-[0.9375rem] leading-relaxed">
        <thead>
          <tr className="text-left text-sm text-muted-foreground">
            <th className="w-24 border-b border-border px-3 py-2.5 font-medium">Čas</th>
            <th className="w-56 border-b border-border px-3 py-2.5 font-medium">Fáze</th>
            <th className="border-b border-border px-3 py-2.5 font-medium">Co dělá vyučující</th>
            <th className="border-b border-border px-3 py-2.5 font-medium">Co dělají žáci</th>
          </tr>
        </thead>
        <tbody>
          {flow.phases.map((p, i) => (
            <tr key={i} className="[&:last-child>td]:border-b-0">
              <td className={cn(cell, "whitespace-nowrap text-muted-foreground")}>{times[i]}</td>
              <td className={cell}>
                <PhasePill name={p.name} tint={tintOf(p.name)} />
                {p.method && <span className="mt-1.5 block">{p.method}</span>}
              </td>
              <td className={cn(cell, "text-muted-foreground")}>{p.teacher}</td>
              <td className={cn(cell, "text-muted-foreground")}>
                {p.pupils}
                {p.evidence.length > 0 && <span className="mt-1 block text-xs">Důkaz: {p.evidence.map((e) => e.technique).join("; ")}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** "Popis aktivit": how to lead each activity, by phase (lessons worked out in the chat carry it). */
function FlowDescriptions({ flow }: { flow: LessonFlow }) {
  const tintOf = phaseTints(flow);
  const described = flow.phases.filter((p) => p.description || p.steps?.length || p.prompts?.length);
  if (!described.length) return null;
  return (
    <div className="space-y-5 pt-2">
      <h3 className="text-xl font-light">Popis aktivit</h3>
      <div className="grid gap-x-7 gap-y-6 sm:grid-cols-[9rem_minmax(0,1fr)]">
        {described.map((p, i) => (
          <Fragment key={i}>
            <div className={cn("pt-0.5 text-xs font-semibold uppercase tracking-wider", tintOf(p.name).text)}>{p.name}</div>
            <div className="space-y-1.5 text-[0.9375rem] leading-relaxed">
              <p className="font-medium">
                {p.method} <span className="font-normal text-muted-foreground">· {p.minutes} min</span>
              </p>
              {p.description && <p className="text-muted-foreground">{p.description}</p>}
              {(p.steps?.length ?? 0) > 0 && (
                <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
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
          </Fragment>
        ))}
      </div>
    </div>
  );
}

/** Materials, preparation and adjustments side by side; tips under them. */
function FlowExtras({ flow }: { flow: LessonFlow }) {
  const columns = [
    { label: "Pomůcky", items: flow.materials },
    { label: "Příprava před hodinou", items: flow.preparation ?? [] },
    {
      label: "Pro různé žáky",
      items: [...(flow.faster ?? []).map((x) => `Rychlejší: ${x}`), ...(flow.support ?? []).map((x) => `S podporou: ${x}`)],
    },
  ].filter((c) => c.items.length > 0);
  const tips = flow.tips ?? [];
  if (!columns.length && !tips.length) return null;
  return (
    <div className="space-y-5 border-t border-border/40 pt-6">
      {columns.length > 0 && (
        <div className="grid gap-7 md:grid-cols-3">
          {columns.map((c) => (
            <div key={c.label} className="text-sm leading-relaxed">
              <p className="mb-1.5 font-medium">{c.label}</p>
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                {c.items.map((x, j) => (
                  <li key={j}>{x}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {tips.length > 0 && (
        <div className="text-sm leading-relaxed">
          <p className="mb-1.5 font-medium">Tipy z praxe</p>
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            {tips.map((x, j) => (
              <li key={j}>{x}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function LessonFlowCard({ lesson }: { lesson: LessonDetail }) {
  const { toast } = useToast();
  const save = useSaveLessonFlow();
  const saved = flowFromMaterials(lesson.materials);
  const [draft, setDraft] = useState<LessonFlow | null>(null);
  const [asking, setAsking] = useState(false);
  // The lesson's length stays what it was; a new course is 45 minutes (the length toggle is gone, teacher's decision 11. 12. 2026).
  const minutes: 45 | 90 = saved?.minutes === 90 ? 90 : 45;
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

  // A lesson saved from the chat keeps its course even before it has a goal and criterion.
  if (!ready && !saved) {
    return <p className="text-sm text-muted-foreground">Průběh hodiny navrhnete, až bude mít lekce cíl a kritérium. Najdete je dole v části „Cíl a kritérium hodnocení“.</p>;
  }

  const controls = (
    <div className="flex flex-wrap items-center gap-2">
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
        <ol className="space-y-8">
          {flow.phases.map((p, i) => (
            <li key={i}>
              <PhaseEditor phase={p} onChange={(np) => setPhase(i, np)} />
            </li>
          ))}
        </ol>
      ) : (
        <FlowTable flow={flow} />
      )}
      {flow.why && !editing && (
        <p className="text-sm text-muted-foreground">
          {FLOW_MODEL_LABELS[flow.model] ?? flow.model}: {flow.why}
        </p>
      )}
      <p className={cn("text-xs", sum === flow.minutes ? "text-muted-foreground" : "text-foreground")}>
        Celkem {sum} min{sum !== flow.minutes ? ` z ${flow.minutes} – upravte minuty fází` : ""}.
      </p>
      {!editing && <FlowDescriptions flow={flow} />}
      {!editing && <FlowExtras flow={flow} />}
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
          </>
        )}
      </div>
    </div>
  );
}
