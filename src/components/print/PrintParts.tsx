import { QRCodeSVG } from "qrcode.react";
import { getScale } from "@/constants/scales";
import { cn } from "@/lib/utils";
import { NOT_GRADED, pupilWords, sheetUrl, type PrintTemplate } from "@/lib/print";
import type { PrintPupil } from "@/hooks/usePrint";

/**
 * The printed pieces (zadání v3 kap. 5.9). Look only through design tokens
 * and these components, so Eva's design can replace them later without
 * touching the data.
 */

export function TickBox({ small }: { small?: boolean }) {
  return (
    <span
      className={cn("inline-block shrink-0 rounded-sm border-foreground", small ? "h-4 w-4 border" : "h-5 w-5 border-2")}
      aria-hidden="true"
    />
  );
}

export function WriteLine({ label, lines = 1 }: { label: string; lines?: number }) {
  return (
    <div className="break-inside-avoid">
      <p className="text-sm font-medium">{label}</p>
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className="h-7 border-b border-foreground/40" />
      ))}
    </div>
  );
}

/** Nickname and the sheet's QR code; the pupil's name never goes on a sheet that gets photographed. */
export function SheetIdentity({ nickname, code, label }: { nickname: string | null; code: string | null; label: string }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b-2 border-foreground pb-2">
      <div className="min-w-0">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="mt-1 text-lg font-medium">
          {nickname ?? (
            <span className="inline-flex items-end gap-2">
              Přezdívka: <span className="inline-block w-56 border-b border-foreground" />
            </span>
          )}
        </p>
      </div>
      {code ? (
        <QRCodeSVG value={sheetUrl(code)} size={72} level="M" marginSize={0} className="h-[18mm] w-[18mm] shrink-0" aria-label={`QR kód listu ${code}`} />
      ) : (
        <span className="h-[18mm] w-[18mm] shrink-0" />
      )}
    </div>
  );
}

/**
 * Propustka: today's goal, the criteria with the steps of the scale and their
 * sentences, two lines for the pupil, a box for the teacher. About 90 seconds
 * to fill in. `half` fits two on an A4 page.
 */
export function Propustka({
  template,
  nickname,
  code,
  heading,
  address,
  half,
}: {
  template: PrintTemplate;
  nickname: string | null;
  code: string | null;
  heading: string;
  address: "ty" | "vy";
  half?: boolean;
}) {
  const words = pupilWords(address);
  return (
    <article
      className={cn(
        "flex flex-col bg-card text-foreground",
        half ? "h-[134mm] overflow-hidden text-[0.92em]" : "min-h-[260mm]",
      )}
      data-testid="propustka"
    >
      <SheetIdentity nickname={nickname} code={code} label={`Propustka · ${heading}`} />
      <section className={half ? "mt-2" : "mt-4"}>
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Dnes se učím</p>
        <p className={half ? "text-base" : "mt-1 text-lg"}>{template.goal}</p>
      </section>
      <section className={half ? "mt-2" : "mt-4"}>
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Jak se mi daří? {words.tick}</p>
        <div className={half ? "mt-1 space-y-1.5" : "mt-2 space-y-3"}>
          {template.criteria.map((c, i) => (
            <div key={c.id ?? i} className="break-inside-avoid">
              <p className="font-medium">{c.pupil}</p>
              <ul className={half ? "mt-0.5 grid grid-cols-2 gap-x-3 gap-y-0.5" : "mt-1 space-y-1"}>
                {getScale(c.level_scale).levels.map((l) => (
                  <li key={l.code} className="flex items-start gap-2 text-sm leading-tight">
                    <TickBox small={half} />
                    <span className="w-5 shrink-0 font-medium">{l.letter}</span>
                    <span>{c.scale[l.code]}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
      <section className={cn("grid gap-x-4", half ? "mt-2 grid-cols-2" : "mt-4 gap-y-2")}>
        <WriteLine label="Co mi pomohlo:" lines={half ? 1 : 2} />
        <WriteLine label="Na čem chci ještě pracovat:" lines={half ? 1 : 2} />
      </section>
      <section className={cn("break-inside-avoid", half ? "mt-2" : "mt-4")}>
        <p className="text-sm font-medium">Komentář učitele</p>
        <div className={cn("rounded-md border border-foreground/40", half ? "h-10" : "h-20")} />
      </section>
      <p className="mt-auto pt-2 text-center text-xs text-muted-foreground">{NOT_GRADED}</p>
    </article>
  );
}

/** First page for the teacher only: who has which nickname. Not to be photographed. */
export function HandoutList({ pupils, heading }: { pupils: PrintPupil[]; heading: string }) {
  return (
    <article className="bg-card text-foreground">
      <header className="border-b-2 border-foreground pb-2">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Rozdávací seznam · jen pro učitele, nefotit</p>
        <p className="mt-1 text-lg font-medium">{heading}</p>
      </header>
      <table className="mt-3 w-full border-collapse text-sm">
        <thead>
          <tr>
            <th className="border border-foreground/50 px-2 py-1 text-left">Jméno</th>
            <th className="border border-foreground/50 px-2 py-1 text-left">Přezdívka na listu</th>
          </tr>
        </thead>
        <tbody>
          {pupils.map((p) => (
            <tr key={p.id}>
              <td className="border border-foreground/50 px-2 py-1">
                {p.last_name} {p.first_name}
              </td>
              <td className="border border-foreground/50 px-2 py-1">{p.nickname}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}

/** A printed page: on screen a card, on paper exactly one sheet. */
export function PrintPage({ children, className, landscape }: { children: React.ReactNode; className?: string; landscape?: boolean }) {
  return (
    <div
      className={cn(
        "mx-auto mb-8 break-after-page rounded-xl border bg-card p-8 print:mb-0 print:max-w-none print:rounded-none print:border-0 print:p-0",
        landscape ? "max-w-[297mm]" : "max-w-[210mm]",
        className,
      )}
    >
      {children}
    </div>
  );
}
