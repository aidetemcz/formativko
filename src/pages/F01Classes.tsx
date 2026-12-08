import { useState, useMemo } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { SearchBar } from "@/components/shared/SearchBar";
import { useClasses, useAllClassStudents } from "@/hooks/useClasses";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Plus, Users } from "lucide-react";
import { usePageTitle } from "@/hooks/usePageTitle";
import { ListSkeleton } from "@/components/shared/ListSkeleton";
import { classTile } from "@/constants/classTiles";
import { cn } from "@/lib/utils";

function ClassCard({ cls, studentCount, index }: { cls: { id: string; name: string }; studentCount: number; index: number }) {
  return (
    <Link
      to={`/tridy/${cls.id}`}
      className={cn(
        "flex min-h-[8.5rem] flex-col justify-between rounded-2xl p-5 text-white shadow-md shadow-primary/10 transition-transform hover:-translate-y-0.5",
        classTile(index),
      )}
    >
      <span className="text-lg font-bold">{cls.name}</span>
      <span className="flex items-center gap-1.5 text-sm font-semibold text-white/90">
        <Users className="h-4 w-4" />
        {studentCount} {studentCount === 1 ? "žák" : studentCount > 1 && studentCount < 5 ? "žáci" : "žáků"}
      </span>
    </Link>
  );
}

export default function F01Classes() {
  usePageTitle("Třídy");
  const { data: classes = [], isLoading } = useClasses();
  const [search, setSearch] = useState("");

  const { data: allClassStudents = [] } = useAllClassStudents();

  const countMap = useMemo(() => {
    const map: Record<string, number> = {};
    allClassStudents.forEach((cs) => {
      map[cs.class_id] = (map[cs.class_id] || 0) + 1;
    });
    return map;
  }, [allClassStudents]);

  const filtered = useMemo(() => {
    let result = [...classes].sort((a, b) => a.name.localeCompare(b.name, "cs"));
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter((c) => c.name.toLowerCase().includes(q));
    }
    return result;
  }, [classes, search]);

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto">
        <PageHeader
          title="Třídy"
          help="Třídy a žáci, u kterých sbíráte důkazy o učení. V detailu třídy uvidíte, kdo je připravený na hodnocení a komu ještě důkazy chybí."
          actions={
            <Button asChild>
              <Link to="/create-class">
                <Plus />
                Nová třída
              </Link>
            </Button>
          }
        />

        <div className="flex flex-col sm:flex-row gap-4 mb-4">
          <SearchBar placeholder="Hledat třídu..." value={search} onChange={setSearch} />
        </div>

        {isLoading ? (
          <ListSkeleton variant="row" count={6} />
        ) : filtered.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            {classes.length === 0 ? (
              <div>
                <Users className="h-10 w-10 mx-auto mb-3 text-muted-foreground/50" />
                <p>Zatím nemáte žádné třídy.</p>
                <Button asChild variant="outline" className="mt-3">
                  <Link to="/create-class">Vytvořit první třídu</Link>
                </Button>
              </div>
            ) : (
              "Žádné třídy neodpovídají vyhledávání."
            )}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((cls, i) => (
              <ClassCard key={cls.id} cls={cls} studentCount={countMap[cls.id] || 0} index={i} />
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
