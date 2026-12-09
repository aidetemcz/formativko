import { Link, useNavigate } from "react-router-dom";
import type { WizardPrefill } from "@/pages/LessonPlanWizard";
import { ArrowRight, Check, Loader2, Sparkles, X } from "lucide-react";
import { LevelChip } from "@/components/shared/LevelChip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getScale, type ScaleCode } from "@/constants/scales";
import { snapshotChanges, type LessonSnapshot, type Proposal } from "@/lib/buddy";
import { cn } from "@/lib/utils";
import { LessonDesignView } from "@/components/buddy/LessonDesignView";

function Side({ label, children, muted }: { label: string; children: React.ReactNode; muted?: boolean }) {
  return (
    <div className={cn("min-w-0 rounded-lg border p-2.5 text-sm", muted ? "bg-muted/40 text-muted-foreground" : "bg-card")}>
      <p className="mb-1 text-[0.6875rem] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}

function BeforeAfter({ title, before, after }: { title: string; before: React.ReactNode; after: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-medium">{title}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Side label="Před" muted>
          {before}
        </Side>
        <Side label="Po">{after}</Side>
      </div>
    </div>
  );
}

function Criteria({ criteria, scale }: { criteria: LessonSnapshot["criteria"]; scale?: ScaleCode }) {
  if (criteria.length === 0) return <p>Bez kritérií</p>;
  return (
    <ol className="list-decimal space-y-2 pl-4">
      {criteria.map((c, i) => (
        <li key={i}>
          <p>{c.teacher}</p>
          {c.pupil && <p className="text-xs text-muted-foreground">Pro žáka: {c.pupil}</p>}
          {c.scale && (
            <ul className="mt-1 space-y-0.5">
              {getScale(scale).levels.map((l) =>
                c.scale?.[l.code] ? (
                  <li key={l.code} className="flex items-start gap-1.5 text-xs">
                    <LevelChip level={l.code} scale={scale} className="h-5 min-w-5 shrink-0" />
                    <span>{c.scale[l.code]}</span>
                  </li>
                ) : null,
              )}
            </ul>
          )}
        </li>
      ))}
    </ol>
  );
}

const FIELD_LABELS = {
  title: "Název",
  description: "Popis",
  month: "Měsíc",
  hours: "Dotace (hodin)",
  planned_activities: "Průběh hodiny",
} as const;

function text(value: unknown) {
  return value === null || value === undefined || value === "" ? <span className="text-muted-foreground">—</span> : <span className="whitespace-pre-line">{String(value)}</span>;
}

/** Before and after of a lesson, only for what changes. */
export function LessonDiff({ before, after }: { before: LessonSnapshot; after: LessonSnapshot }) {
  const changes = snapshotChanges(before, after);
  const fields = Object.keys(changes.info) as (keyof typeof FIELD_LABELS)[];
  if (fields.length === 0 && !changes.goal && !changes.criteria) {
    return <p className="text-sm text-muted-foreground">Návrh nic nemění.</p>;
  }
  return (
    <div className="space-y-3">
      {fields.map((f) => (
        <BeforeAfter key={f} title={FIELD_LABELS[f]} before={text(before[f])} after={text(after[f])} />
      ))}
      {changes.goal && (
        <BeforeAfter
          title="Výukový cíl"
          before={before.goal ? <GoalText goal={before.goal} /> : text(null)}
          after={<GoalText goal={changes.goal} />}
        />
      )}
      {changes.criteria && (
        <BeforeAfter
          title="Kritéria a škála"
          before={<Criteria criteria={before.criteria} scale={before.level_scale} />}
          after={<Criteria criteria={after.criteria} scale={after.level_scale ?? before.level_scale} />}
        />
      )}
    </div>
  );
}

function GoalText({ goal }: { goal: { teacher: string; pupil: string } }) {
  return (
    <>
      <p>{goal.teacher}</p>
      {goal.pupil && <p className="mt-1 text-xs text-muted-foreground">Pro žáka: {goal.pupil}</p>}
    </>
  );
}

function NewLesson({ lesson }: { lesson: LessonSnapshot }) {
  return (
    <div className="space-y-2 rounded-lg border bg-card p-3 text-sm">
      <p className="font-medium">{lesson.title}</p>
      <p className="text-xs text-muted-foreground">
        {[lesson.month, lesson.hours != null ? `${lesson.hours} h` : null].filter(Boolean).join(" · ")}
      </p>
      {lesson.description && <p>{lesson.description}</p>}
      {lesson.planned_activities && <p className="whitespace-pre-line text-muted-foreground">{lesson.planned_activities}</p>}
      {lesson.goal && (
        <div>
          <p className="text-xs font-medium">Výukový cíl</p>
          <GoalText goal={lesson.goal} />
        </div>
      )}
      {lesson.criteria.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-medium">Kritéria a škála JČTÚ</p>
          <Criteria criteria={lesson.criteria} scale={lesson.level_scale} />
        </div>
      )}
    </div>
  );
}

/**
 * A change Buddy proposes, as a preview (zadání kap. 5.2, bod 3). Nothing is
 * saved until the teacher clicks "Uložit".
 */
/**
 * Assistant 07: the thematic plan as a table; "Otevřít v generátoru lekcí"
 * hands its rows to the wizard at the step Rozsah. Nothing is saved here.
 */
function ThematicPlanCard({
  proposal,
  onDiscard,
}: {
  proposal: Extract<Proposal, { type: "thematic_plan" }>;
  onDiscard: () => void;
}) {
  const navigate = useNavigate();
  const { plan } = proposal;
  const hours = plan.rows.reduce((n, r) => n + r.hours, 0);
  const prefill: WizardPrefill = {
    source: {
      kind: "tp",
      summary: plan.summary,
      subject: proposal.subject_name,
      grade: proposal.grade,
      rows: plan.rows.map((r) => ({ month: r.month, week: r.week, topic: r.topic, svp_end: r.svp_end, textbook: r.textbook })),
      outcomes: plan.covered.map((c) => ({ text: c.text, rvp_code: c.code })),
    },
    subjectId: proposal.subject_id ?? undefined,
    classId: proposal.class_id ?? undefined,
    count: hours || undefined,
    months: proposal.months,
    startStep: 2,
  };
  return (
    <div className="rounded-xl border border-brand/30 bg-brand-soft/40 p-3 sm:p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Badge variant="plain" className="bg-brand-soft text-brand-strong">
          Tematický plán
        </Badge>
        <span className="text-sm text-muted-foreground">
          {[proposal.subject_name, proposal.class_name ? `třída ${proposal.class_name}` : proposal.grade, `${proposal.hours_per_week} h týdně`, `${hours} h v plánu`]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </div>
      {plan.summary && <p className="mb-3 text-sm">{plan.summary}</p>}
      <div className="mb-3 max-h-96 overflow-auto rounded-lg border">
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 bg-card">
            <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
              <th className="px-2 py-1.5 font-medium">Měsíc</th>
              <th className="px-2 py-1.5 font-medium">Téma</th>
              <th className="px-2 py-1.5 font-medium">Očekávaný výsledek</th>
              <th className="px-2 py-1.5 text-right font-medium">h</th>
            </tr>
          </thead>
          <tbody>
            {plan.rows.map((r, i) => (
              <tr key={i} className="border-t align-top">
                <td className="whitespace-nowrap px-2 py-1.5 text-muted-foreground">
                  {r.month} {r.week}
                </td>
                <td className="px-2 py-1.5">{r.topic}</td>
                <td className="px-2 py-1.5 text-xs text-muted-foreground">{r.svp_end}</td>
                <td className="px-2 py-1.5 text-right">{r.hours}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {plan.warnings.length > 0 && (
        <ul className="mb-3 list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
          {plan.warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      )}
      <p className="mb-3 text-xs text-muted-foreground">
        Výsledky RVP ZV 2025 jsou doslova z dat mapy znalostí; rozdělení do ročníků je na ŠVP vaší školy. Ověřte znění v platném RVP.
      </p>
      {proposal.status === "pending" ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => navigate("/lekce/novy-plan", { state: prefill })}>
            <Sparkles />
            Otevřít v generátoru lekcí
          </Button>
          <Button size="sm" variant="outline" onClick={onDiscard}>
            <X />
            Zahodit
          </Button>
        </div>
      ) : (
        <span className="text-sm text-muted-foreground">Zahozeno</span>
      )}
    </div>
  );
}

/** start_lesson_plan: the wizard opens prefilled; nothing is saved here. */
function LessonPlanCard({
  proposal,
  onDiscard,
}: {
  proposal: Extract<Proposal, { type: "lesson_plan" }>;
  onDiscard: () => void;
}) {
  const navigate = useNavigate();
  const prefill: WizardPrefill = {
    text: proposal.text || undefined,
    subjectId: proposal.subject_id ?? undefined,
    classId: proposal.class_id ?? undefined,
    count: proposal.count ?? undefined,
  };
  const facts = [
    proposal.subject_name,
    proposal.class_name && `třída ${proposal.class_name}`,
    proposal.count && `${proposal.count} lekcí`,
    proposal.text && "s vloženým plánem",
  ].filter(Boolean);
  return (
    <div className="rounded-xl border border-brand/30 bg-brand-soft/40 p-3 sm:p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Badge variant="plain" className="bg-brand-soft text-brand-strong">
          Generátor lekcí
        </Badge>
        {facts.length > 0 && <span className="text-sm text-muted-foreground">{facts.join(" · ")}</span>}
      </div>
      {proposal.summary && <p className="mb-3 text-sm">{proposal.summary}</p>}
      {proposal.status === "pending" ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => navigate("/lekce/novy-plan", { state: prefill })}>
            <Sparkles />
            Otevřít v generátoru
          </Button>
          <Button size="sm" variant="outline" onClick={onDiscard}>
            <X />
            Zahodit
          </Button>
        </div>
      ) : (
        <span className="text-sm text-muted-foreground">Zahozeno</span>
      )}
    </div>
  );
}

export function ProposalCard({
  proposal,
  onSave,
  onDiscard,
  saving,
  savingStep,
}: {
  proposal: Proposal;
  onSave: () => void;
  onDiscard: () => void;
  saving?: boolean;
  /** What saving a lesson worked out in the chat is filling in now. */
  savingStep?: string | null;
}) {
  if (proposal.type === "lesson_plan") return <LessonPlanCard proposal={proposal} onDiscard={onDiscard} />;
  if (proposal.type === "thematic_plan") return <ThematicPlanCard proposal={proposal} onDiscard={onDiscard} />;
  // A lesson worked out in the chat: the whole write-up, then the button.
  if (proposal.type === "lesson_draft") {
    return (
      <div className="space-y-4">
        {proposal.design && (
          <LessonDesignView design={proposal.design} subject={proposal.lesson.subject_name} grade={proposal.lesson.grade ?? ""} minutes={proposal.lesson.minutes ?? 45} />
        )}
        <div className="flex flex-wrap items-center gap-2">
          {proposal.status === "saved" ? (
            <span className="flex items-center gap-1.5 text-sm">
              <Check className="h-4 w-4" /> Lekce uložena.
            </span>
          ) : proposal.status !== "pending" ? (
            <span className="text-sm text-muted-foreground">Zahozeno</span>
          ) : !proposal.design ? (
            <span className="text-sm text-muted-foreground">Starší návrh lekce. Požádejte Tinyho o nový.</span>
          ) : (
            <>
              {/* Violet, in the answer's text size, so it does not outshine the text. */}
              <Button variant="secondary" onClick={onSave} disabled={saving} className="text-[0.9375rem]">
                {saving ? <Loader2 className="animate-spin" /> : <Check />}
                {savingStep || "Uložit jako lekci"}
              </Button>
              {savingStep && <span className="text-sm text-muted-foreground">Doplňuji výstup z RVP, cíl, kritérium a individualizaci. Chvíli to potrvá.</span>}
            </>
          )}
        </div>
      </div>
    );
  }

  const heading =
    proposal.type === "lesson_update"
      ? { label: "Úprava lekce", name: proposal.lesson_title, href: `/lekce/${proposal.lesson_id}` }
      : proposal.type === "lesson_flow"
        ? { label: "Průběh hodiny do lekce", name: proposal.lesson_title, href: `/lekce/${proposal.lesson_id}` }
      : proposal.type === "lesson_create"
        ? proposal.plan_id
          ? { label: "Nová lekce v plánu", name: proposal.plan_name, href: `/plany/${proposal.plan_id}` }
          : { label: "Nová lekce do knihovny", name: "Lekce", href: "/lekce" }
        : { label: "Úprava plánu", name: proposal.plan_name, href: `/plany/${proposal.plan_id}` };

  return (
    <div className="rounded-xl border border-brand/30 bg-brand-soft/40 p-3 sm:p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Badge variant="plain" className="bg-brand-soft text-brand-strong">
          Návrh
        </Badge>
        <span className="text-sm">
          {heading.label}:{" "}
          <Link to={heading.href} className="font-medium hover:underline">
            {heading.name}
          </Link>
        </span>
      </div>
      {proposal.summary && <p className="mb-3 text-sm text-muted-foreground">{proposal.summary}</p>}

      {proposal.type === "lesson_update" && <LessonDiff before={proposal.before} after={proposal.after} />}
      {proposal.type === "lesson_create" && <NewLesson lesson={proposal.after} />}
      {proposal.type === "lesson_create" && proposal.flow && (
        <div className="mt-2">
          <p className="mb-1 text-xs font-medium text-muted-foreground">Průběh hodiny ({proposal.flow.minutes} min)</p>
          <ol className="space-y-1 text-sm">
            {proposal.flow.phases.map((phase, i) => (
              <li key={i} className="rounded-lg border bg-card px-2.5 py-1.5">
                <span className="font-medium">
                  {phase.name} · {phase.minutes} min
                </span>
                <span className="text-muted-foreground"> · {phase.method}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {proposal.type === "lesson_flow" && (
        <ol className="space-y-1.5 text-sm">
          {proposal.flow.phases.map((phase, i) => (
            <li key={i} className="rounded-lg border bg-card px-2.5 py-1.5">
              <span className="font-medium">
                {phase.name} · {phase.minutes} min
              </span>
              <span className="text-muted-foreground"> · {phase.method}</span>
            </li>
          ))}
        </ol>
      )}
      {proposal.type === "plan_update" && (
        <ul className="space-y-1.5 text-sm">
          {proposal.items.map((item) => (
            <li key={item.lesson_id} className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-2.5 py-1.5">
              <span className="text-muted-foreground">
                {item.before.title}
                {item.before.month ? ` · ${item.before.month}` : ""}
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
              <span>
                {item.after.title}
                {item.after.month ? ` · ${item.after.month}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {proposal.status === "pending" ? (
          <>
            <Button size="sm" onClick={onSave} disabled={saving}>
              {saving ? <Loader2 className="animate-spin" /> : <Check />}
              Uložit
            </Button>
            <Button size="sm" variant="outline" onClick={onDiscard} disabled={saving}>
              <X />
              Zahodit
            </Button>
            <span className="text-xs text-muted-foreground">Dokud neuložíte, nic se nezmění.</span>
          </>
        ) : proposal.status === "saved" ? (
          <span className="flex items-center gap-1.5 text-sm">
            <Check className="h-4 w-4" /> Uloženo. Změnu vrátíte v historii lekce.
          </span>
        ) : (
          <span className="text-sm text-muted-foreground">Zahozeno</span>
        )}
      </div>
    </div>
  );
}
