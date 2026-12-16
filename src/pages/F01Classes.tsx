import { Fragment, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Users } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { SectionTabs } from "@/components/layout/SectionTabs";
import { TRIDY_TABS } from "@/lib/sections";
import { SearchBar } from "@/components/shared/SearchBar";
import { ListSkeleton } from "@/components/shared/ListSkeleton";
import { Button } from "@/components/ui/button";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useClassesList } from "@/hooks/useClassesList";
import { classRows, fold, lastActivityLabel, searchClasses, type ClassRow } from "@/lib/classList";

/** The matched part of a name in yellow; accents do not matter. */
function Highlight({ text, query }: { text: string; query: string }) {
  const q = fold(query.trim());
  if (!q) return <>{text}</>;
  const chars = [...text];
  const folded = chars.map((c) => fold(c));
  const flat = folded.join("");
  const at = flat.indexOf(q);
  if (at < 0) return <>{text}</>;
  // Map positions in the folded text back to characters of the original.
  let pos = 0;
  let start = -1;
  let end = chars.length;
  chars.forEach((_, i) => {
    if (start < 0 && pos >= at) start = i;
    pos += folded[i].length;
    if (start >= 0 && end === chars.length && pos >= at + q.length) end = i + 1;
  });
  return (
    <>
      {chars.slice(0, start).join("")}
      <mark className="bg-transparent text-primary">{chars.slice(start, end).join("")}</mark>
      {chars.slice(end).join("")}
    </>
  );
}

function pupilsLabel(n: number) {
  return n === 1 ? "žák" : n > 1 && n < 5 ? "žáci" : "žáků";
}

/** One bar: its width is the lessons taught, the yellow part those with evidence of learning. */
function EvidenceBar({ row }: { row: ClassRow }) {
  if (!row.taught) return <span className="text-sm text-muted-foreground">Zatím žádná probraná lekce</span>;
  const share = Math.round((row.withEvidence / row.taught) * 100);
  return (
    <div className="space-y-1.5">
      <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`Důkazy u ${row.withEvidence} z ${row.taught} probraných lekcí`}>
        <div className="h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
      </div>
      <p className="text-xs text-muted-foreground">
        Důkazy u {row.withEvidence} z {row.taught} probraných lekcí
      </p>
    </div>
  );
}

/** Two subjects, the rest behind "+N dalších" (a 1st-stage class may have all of them). */
function Subjects({ subjects }: { subjects: string[] }) {
  const [open, setOpen] = useState(false);
  if (!subjects.length) return <span className="text-muted-foreground">–</span>;
  const shown = open ? subjects : subjects.slice(0, 2);
  const rest = subjects.length - shown.length;
  return (
    <span>
      {shown.join(", ")}
      {rest > 0 && (
        <button
          type="button"
          title={subjects.slice(2).join(", ")}
          onClick={() => setOpen(true)}
          className="ml-2 rounded-full border border-muted-foreground px-2.5 py-0.5 text-xs text-foreground hover:border-foreground"
        >
          +{rest} {rest === 1 ? "další" : rest < 5 ? "další" : "dalších"}
        </button>
      )}
    </span>
  );
}

export default function F01Classes() {
  usePageTitle("Třídy");
  const { data, isLoading } = useClassesList();
  const [search, setSearch] = useState("");
  const rows = useMemo(() => (data ? classRows(data) : []), [data]);
  const hits = useMemo(() => searchClasses(rows, data ?? { pupils: [] }, search), [rows, data, search]);
  const searching = search.trim().length > 0;

  const cell = "border-b border-border/40 px-3 py-4 align-middle";
  return (
    <AppLayout>
      <div className="mx-auto max-w-5xl">
        <PageHeader
          title="Třídy a žáci"
          help="Třídy a žáci, u kterých sbíráte důkazy o učení. Pruh ukazuje probrané lekce a žlutě ty, ke kterým už máte důkazy. V detailu třídy uvidíte, kdo je připravený na hodnocení."
          actions={
            <Button asChild>
              <Link to="/create-class">
                <Plus />
                Nová třída
              </Link>
            </Button>
          }
        />
        <SectionTabs tabs={TRIDY_TABS} label="Třídy a žáci" />

        <div className="mb-6">
          <SearchBar placeholder="Hledat třídu, žáka nebo předmět…" value={search} onChange={setSearch} />
        </div>

        {isLoading ? (
          <ListSkeleton variant="row" count={6} />
        ) : rows.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground">
            <Users className="mx-auto mb-3 h-10 w-10 text-muted-foreground/50" />
            <p>Zatím nemáte žádné třídy.</p>
            <Button asChild variant="outline" className="mt-3">
              <Link to="/create-class">Vytvořit první třídu</Link>
            </Button>
          </div>
        ) : (
          <div className="space-y-8">
            {searching && hits.pupils.length > 0 && (
              <section aria-labelledby="hledani-zaci" className="space-y-3">
                <h2 id="hledani-zaci" className="text-small uppercase tracking-[0.12em] text-muted-foreground">
                  Žáci · {hits.pupils.length}
                </h2>
                <div className="flex flex-wrap gap-2.5">
                  {hits.pupils.map((p) => (
                    <Link
                      key={`${p.id}-${p.className}`}
                      to={`/zaci/${p.id}`}
                      className="flex items-center gap-2 rounded-full border bg-card px-4 py-2 text-[0.9375rem] hover:border-foreground"
                    >
                      {/* One span, so the chip's gap does not split the name around the match. */}
                      <span>
                        <Highlight text={p.name} query={search} />
                      </span>
                      <span className="text-sm text-muted-foreground">{p.className}</span>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {searching && hits.classes.length === 0 && hits.pupils.length === 0 ? (
              <p className="py-12 text-center text-muted-foreground">Nic takového mezi třídami, žáky ani předměty není.</p>
            ) : hits.classes.length > 0 ? (
              <section aria-labelledby="tridy-seznam" className="space-y-3">
                {searching && (
                  <h2 id="tridy-seznam" className="text-small uppercase tracking-[0.12em] text-muted-foreground">
                    Třídy · {hits.classes.length}
                  </h2>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[44rem] border-collapse text-[0.9375rem]">
                    <thead>
                      <tr className="text-left text-sm text-muted-foreground">
                        <th className="w-32 border-b border-border px-3 py-2.5 font-medium">Třída</th>
                        <th className="w-20 border-b border-border px-3 py-2.5 font-medium">Žáci</th>
                        <th className="border-b border-border px-3 py-2.5 font-medium">{searching ? "Proč se ukazuje" : "Předměty"}</th>
                        <th className="w-72 border-b border-border px-3 py-2.5 font-medium">Probrané lekce s důkazy</th>
                        <th className="w-28 border-b border-border px-3 py-2.5 font-medium">Naposledy</th>
                      </tr>
                    </thead>
                    <tbody>
                      {hits.classes.map(({ row, reasons }) => (
                        <tr key={row.id} className="[&:last-child>td]:border-b-0">
                          <td className={cell}>
                            <Link to={`/tridy/${row.id}`} className="text-base font-medium hover:text-primary">
                              <Highlight text={row.name} query={search} />
                            </Link>
                          </td>
                          <td className={`${cell} text-muted-foreground`}>
                            {row.pupils} <span className="sr-only">{pupilsLabel(row.pupils)}</span>
                          </td>
                          <td className={`${cell} text-muted-foreground`}>
                            {searching && reasons.length ? (
                              reasons.map((r, i) => (
                                <Fragment key={i}>
                                  {i > 0 && " · "}
                                  <Highlight text={r} query={search} />
                                </Fragment>
                              ))
                            ) : (
                              <Subjects subjects={row.subjects} />
                            )}
                          </td>
                          <td className={cell}>
                            <EvidenceBar row={row} />
                          </td>
                          <td className={`${cell} text-muted-foreground`}>{lastActivityLabel(row.lastActivity)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex flex-wrap gap-5 pt-1 text-sm text-muted-foreground">
                  <span className="flex items-center gap-2">
                    <span className="h-2.5 w-5 rounded-full bg-muted" aria-hidden="true" />
                    probrané lekce
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="h-2.5 w-5 rounded-full bg-primary" aria-hidden="true" />z nich lekce s důkazy o učení
                  </span>
                </div>
              </section>
            ) : null}
            {!search.trim() && (data?.archived?.length ?? 0) > 0 && (
              <details className="text-sm">
                <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                  Archivované třídy ({data!.archived!.length})
                </summary>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {data!.archived!.map((c) => (
                    <li key={c.id}>
                      <Link to={`/tridy/${c.id}`} className="inline-block rounded-full border border-border px-3 py-1 text-muted-foreground hover:border-foreground hover:text-foreground">
                        {c.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
