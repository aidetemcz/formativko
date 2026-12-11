import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, Copy, Plus, Trash2 } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { SectionTabs } from "@/components/layout/SectionTabs";
import { SearchBar } from "@/components/shared/SearchBar";
import { EmptyState } from "@/components/shared/EmptyState";
import { ListSkeleton } from "@/components/shared/ListSkeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DeletePlanDialog, ReusePlanDialog, type PlanRef } from "@/components/plan/PlanDialogs";
import { usePlansList } from "@/hooks/useCourses";
import { usePageTitle } from "@/hooks/usePageTitle";
import { subjectChipClasses } from "@/constants/subjectColors";
import { UCIVO_TABS } from "@/lib/sections";
import { filterPlans, lessonsLabel } from "@/lib/plans";

/** Učivo → Tematické plány: every plan in one table, to open, reuse for another class or delete. */
export default function Plany() {
  usePageTitle("Tematické plány");
  const { data = [], isLoading } = usePlansList();
  const [search, setSearch] = useState("");
  const [reuse, setReuse] = useState<PlanRef | null>(null);
  const [remove, setRemove] = useState<PlanRef | null>(null);

  const rows = useMemo(
    () =>
      filterPlans(
        data.map((c) => ({ id: c.id, name: c.name, subject: c.subjects?.name ?? "", className: c.classes?.name ?? "", lessons: c.lessons })),
        search,
      ),
    [data, search],
  );
  const byId = useMemo(() => new Map(data.map((c) => [c.id, c])), [data]);
  const ref = (id: string): PlanRef => {
    const c = byId.get(id);
    return { id, name: c?.name ?? "", subject: c?.subjects?.name, classId: c?.class_id };
  };

  return (
    <AppLayout>
      <div className="mx-auto max-w-5xl">
        <PageHeader
          title="Učivo"
          help="Tematické plány všech tříd. Plán z loňska nebo z paralelky zduplikujete pro jinou třídu: dostane nový plán se stejnými lekcemi. Smazáním plánu o lekce nepřijdete, zůstanou v záložce Lekce."
          actions={
            <Button asChild>
              <Link to="/courses/create">
                <Plus />
                Nový plán
              </Link>
            </Button>
          }
        />
        <SectionTabs tabs={UCIVO_TABS} label="Učivo" />

        <div className="mb-4">
          <SearchBar placeholder="Hledat plán, předmět nebo třídu…" value={search} onChange={setSearch} />
        </div>

        {isLoading ? (
          <ListSkeleton variant="row" />
        ) : data.length === 0 ? (
          <EmptyState icon={BookOpen} title="Zatím nemáte žádný tematický plán">
            Plán založíte tlačítkem Nový plán nebo v předmětu. Celý plán vám pomůže navrhnout i Tiny přes @tematicky-plan.
          </EmptyState>
        ) : rows.length === 0 ? (
          <p className="py-12 text-center text-muted-foreground">Hledání nic nenašlo.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Plán</TableHead>
                <TableHead>Předmět</TableHead>
                <TableHead>Třída</TableHead>
                <TableHead>Lekce</TableHead>
                <TableHead className="w-24">
                  <span className="sr-only">Akce</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <Link to={`/plany/${r.id}`} className="font-medium hover:underline">
                      {r.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {r.subject && (
                      <Badge variant="plain" className={subjectChipClasses(r.subject)}>
                        {r.subject}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>{r.className}</TableCell>
                  <TableCell className="text-muted-foreground">{lessonsLabel(r.lessons)}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" title="Duplikovat pro jinou třídu" aria-label={`Duplikovat plán ${r.name} pro jinou třídu`} onClick={() => setReuse(ref(r.id))}>
                        <Copy />
                      </Button>
                      <Button variant="ghost" size="icon" title="Smazat plán" aria-label={`Smazat plán ${r.name}`} onClick={() => setRemove(ref(r.id))}>
                        <Trash2 />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        <ReusePlanDialog plan={reuse} onOpenChange={(o) => !o && setReuse(null)} />
        <DeletePlanDialog plan={remove} onOpenChange={(o) => !o && setRemove(null)} />
      </div>
    </AppLayout>
  );
}
