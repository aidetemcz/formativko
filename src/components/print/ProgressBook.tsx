import { getScale } from "@/constants/scales";
import { cn } from "@/lib/utils";
import { NOT_GRADED, pupilWords, type PrintTemplate } from "@/lib/print";
import { SheetIdentity, WriteLine } from "@/components/print/PrintParts";

/** Cover of the progress book: the pupil's name lives only here, and the cover is not photographed. */
export function BookCover({ name, className, period, subject }: { name: string; className: string; period: string; subject: string }) {
  return (
    <article className="flex min-h-[250mm] flex-col items-center justify-center gap-4 text-center text-foreground">
      <p className="text-sm uppercase tracking-widest text-muted-foreground">Kniha pokroku</p>
      <p className="text-4xl font-semibold">{name}</p>
      <p className="text-xl">{[className, subject].filter(Boolean).join(" · ")}</p>
      <p className="text-lg text-muted-foreground">{period}</p>
      <p className="mt-16 max-w-md text-xs text-muted-foreground">Obálka se nefotí. Vnitřní stránky mají přezdívku a QR kód, ne jméno.</p>
    </article>
  );
}

/** Empty steps of the scale, lowest on the left, for the pupil to colour in. */
function Steps({ scale }: { scale: string }) {
  const levels = getScale(scale).levels;
  return (
    <span className="flex shrink-0 items-end gap-0.5" aria-hidden="true">
      {levels.map((l, i) => (
        <span
          key={l.code}
          className="flex w-7 items-end justify-center rounded-t-sm border border-b-2 border-foreground pb-0.5 text-xs font-medium"
          style={{ height: `${1.1 + i * 0.45}rem` }}
        >
          {l.letter}
        </span>
      ))}
    </span>
  );
}

export interface BookEntry {
  number: number;
  title: string;
  template: PrintTemplate;
}

function LessonBlock({ entry }: { entry: BookEntry }) {
  return (
    <section className="break-inside-avoid rounded-lg border border-foreground/50 p-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-semibold">
          Ostrůvek {entry.number} · {entry.title}
        </p>
        <p className="shrink-0 text-sm">
          Datum: <span className="inline-block w-24 border-b border-foreground" />
        </p>
      </div>
      <p className="mt-1 text-sm">
        <span className="text-muted-foreground">Dnes se učím: </span>
        {entry.template.goal}
      </p>
      <ul className="mt-2 space-y-1.5">
        {entry.template.criteria.map((c) => (
          <li key={c.id} className="flex items-end justify-between gap-3 text-sm">
            <span>{c.pupil}</span>
            <Steps scale={c.level_scale} />
          </li>
        ))}
      </ul>
      <div className="mt-2 grid grid-cols-2 gap-x-4">
        <WriteLine label="Co mi pomohlo:" />
        <WriteLine label="Na čem chci pracovat:" />
      </div>
      <p className="mt-2 text-sm">
        Učitel: <span className="inline-block w-[80%] border-b border-foreground/60" />
      </p>
    </section>
  );
}

/** An inner page of the book: nickname, the page's QR, one or two lessons, and at a topic's end the pupil's own goal. */
export function BookPageSheet({
  nickname,
  code,
  topic,
  entries,
  topicEnd,
  address,
}: {
  nickname: string;
  code: string | null;
  topic: string;
  entries: BookEntry[];
  topicEnd: boolean;
  address: "ty" | "vy";
}) {
  const words = pupilWords(address);
  return (
    <article className="flex min-h-[260mm] flex-col text-foreground" data-testid="book-page">
      <SheetIdentity nickname={nickname} code={code} label={`Kniha pokroku · ${topic}`} />
      <p className="mt-2 text-xs text-muted-foreground">{words.steps}</p>
      <div className={cn("mt-2 space-y-3")}>
        {entries.map((e) => (
          <LessonBlock key={e.number} entry={e} />
        ))}
      </div>
      {topicEnd && (
        <section className="mt-3 break-inside-avoid rounded-lg border-2 border-foreground p-3">
          <p className="font-semibold">{words.nextGoal}</p>
          <p className="text-xs text-muted-foreground">{words.nextGoalHint}</p>
          <div className="h-7 border-b border-foreground/40" />
          <div className="h-7 border-b border-foreground/40" />
        </section>
      )}
      <p className="mt-auto pt-2 text-center text-xs text-muted-foreground">{NOT_GRADED}</p>
    </article>
  );
}
