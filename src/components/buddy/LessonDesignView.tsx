import { EUR_LABELS, phasesByEur, phaseTimes, type LessonDesign } from "@/lib/lessonDesign";

function Heading({ children }: { children: React.ReactNode }) {
  return <h3 className="pt-3 text-lg font-light">{children}</h3>;
}

function List({ items, ordered }: { items: string[]; ordered?: boolean }) {
  if (!items.length) return null;
  const Tag = ordered ? "ol" : "ul";
  return (
    <Tag className={ordered ? "list-decimal space-y-1 pl-5" : "list-disc space-y-1 pl-5"}>
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </Tag>
  );
}

/**
 * A lesson worked out in the chat, laid out like a lesson write-up: overview,
 * the course of the lesson as a table, the activities by E-U-R, preparation
 * and adjustments (teacher's decision 9. 12. 2026, after the Cowork lesson).
 */
export function LessonDesignView({ design, subject, grade, minutes }: { design: LessonDesign; subject: string; grade: string; minutes: number }) {
  const times = phaseTimes(design.phases);
  const facts: [string, string][] = (
    [
      ["Předmět a ročník", [subject, grade].filter(Boolean).join(", ")],
      ["Délka", `${minutes} minut`],
      ["Téma", design.topic],
      ["Co rozvíjíme", design.develops],
      ["Forma práce", design.social_form],
      ["Pomůcky", design.materials.join(", ")],
    ] as [string, string][]
  ).filter(([, v]) => v.trim());

  return (
    <article className="space-y-3 text-[0.9375rem] leading-relaxed">
      <h2 className="text-2xl font-light">{design.title}</h2>
      {design.overview && <p>{design.overview}</p>}
      {facts.length > 0 && (
        <ul className="list-disc space-y-1 pl-5">
          {facts.map(([k, v]) => (
            <li key={k}>
              <span className="font-medium">{k}:</span> {v}
            </li>
          ))}
        </ul>
      )}

      <Heading>Průběh lekce</Heading>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="text-left">
              <th className="border border-border px-2 py-1.5 font-medium">Čas</th>
              <th className="border border-border px-2 py-1.5 font-medium">Fáze</th>
              <th className="border border-border px-2 py-1.5 font-medium">Co dělá vyučující</th>
              <th className="border border-border px-2 py-1.5 font-medium">Co dělají žáci</th>
            </tr>
          </thead>
          <tbody>
            {design.phases.map((p, i) => (
              <tr key={i} className="align-top">
                <td className="whitespace-nowrap border border-border px-2 py-1.5">{times[i]}</td>
                <td className="border border-border px-2 py-1.5">
                  {p.name}
                  <span className="block text-xs text-muted-foreground">{EUR_LABELS[p.eur]}</span>
                </td>
                <td className="border border-border px-2 py-1.5">{p.teacher}</td>
                <td className="border border-border px-2 py-1.5">{p.pupils}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Heading>Popis aktivit</Heading>
      {phasesByEur(design.phases).map((group) => (
        <section key={`${group.eur}-${group.phases[0].name}`} className="space-y-3">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{EUR_LABELS[group.eur]}</p>
          {group.phases.map((p, i) => (
            <div key={i} className="space-y-2">
              <p className="font-medium">
                {p.name} <span className="font-normal text-muted-foreground">({p.minutes} min)</span>
              </p>
              {p.description && <p>{p.description}</p>}
              <List items={p.steps} ordered />
              {p.prompts.length > 0 && (
                <ul className="space-y-1 border-l-2 border-border pl-3 text-muted-foreground">
                  {p.prompts.map((q, j) => (
                    <li key={j}>{q}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>
      ))}

      {design.preparation.length > 0 && (
        <>
          <Heading>Příprava před hodinou</Heading>
          <List items={design.preparation} ordered />
        </>
      )}
      {(design.faster.length > 0 || design.support.length > 0 || design.tips.length > 0) && (
        <>
          <Heading>Úpravy pro různé žáky a tipy z praxe</Heading>
          {design.faster.length > 0 && <p className="font-medium">Pro rychlejší žáky</p>}
          <List items={design.faster} />
          {design.support.length > 0 && <p className="font-medium">Pro žáky, kteří potřebují víc podpory</p>}
          <List items={design.support} />
          {design.tips.length > 0 && <p className="font-medium">Tipy z praxe</p>}
          <List items={design.tips} />
        </>
      )}
    </article>
  );
}
