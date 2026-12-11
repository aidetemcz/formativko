import { useState, useMemo } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { SectionTabs } from "@/components/layout/SectionTabs";
import { UCIVO_TABS } from "@/lib/sections";
import { SearchBar } from "@/components/shared/SearchBar";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import { Plus, Trash2, Book, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { subjectChipClasses } from "@/constants/subjectColors";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useSubjects, useDeleteSubject } from "@/hooks/useSubjects";
import { useCourses } from "@/hooks/useCourses";
import { useLessonLibrary } from "@/hooks/useLessonLibrary";
import { subjectCounts, subjectCountsLabel } from "@/lib/plans";
import { useToast } from "@/hooks/use-toast";
import { usePageTitle } from "@/hooks/usePageTitle";

export default function H01Subjects() {
  usePageTitle("Předměty");
  const { data: subjects = [], isLoading } = useSubjects();
  const { data: plans = [] } = useCourses();
  const { data: lessons = [] } = useLessonLibrary();
  const deleteSubject = useDeleteSubject();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);

  const filteredSubjects = useMemo(() => {
    if (!search.trim()) return subjects;
    const q = search.toLowerCase();
    return subjects.filter((s) => s.name.toLowerCase().includes(q));
  }, [subjects, search]);

  const counts = useMemo(() => subjectCounts(plans, lessons), [plans, lessons]);

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto">
        <PageHeader
          title="Učivo"
          help="Předměty, které učíte. U každého vidíte, kolik má tematických plánů a lekcí. Cíle a kritéria patří k jednotlivým lekcím."
          actions={
            <Button asChild>
              <Link to="/subjects/create">
                <Plus />
                Nový předmět
              </Link>
            </Button>
          }
        />
        <SectionTabs tabs={UCIVO_TABS} label="Učivo" />

        <div className="flex flex-col sm:flex-row gap-4 mb-4">
          <SearchBar placeholder="Hledat předmět..." value={search} onChange={setSearch} />
        </div>

        {isLoading ? (
          <div className="text-center py-12 text-muted-foreground">Načítání…</div>
        ) : filteredSubjects.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            {subjects.length === 0 ? (
              <div>
                <Book className="h-10 w-10 mx-auto mb-3 text-muted-foreground/50" />
                <p>Zatím nemáte žádné předměty.</p>
                <Button asChild variant="outline" className="mt-3">
                  <Link to="/subjects/create">Vytvořit první předmět</Link>
                </Button>
              </div>
            ) : (
              "Žádné předměty neodpovídají vyhledávání."
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {filteredSubjects.map((subject) => {
              return (
                <div key={subject.id} className="flex items-center gap-2">
                  <Link
                    to={`/predmety/${subject.id}`}
                    className="flex-1 p-4 rounded-xl bg-card border border-border hover:border-input transition-colors"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <Badge variant="plain" className={`${subjectChipClasses(subject.name)} text-sm`}>
                        {subject.name}
                      </Badge>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground">
                        <span>{subjectCountsLabel(counts.get(subject.id))}</span>
                      </div>
                    </div>
                  </Link>
                  <Link
                    to={`/subjects/${subject.id}/edit`}
                    className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent transition-colors shrink-0"
                    title="Přejmenovat předmět"
                  >
                    <Pencil className="h-4 w-4" />
                  </Link>
                  <button
                    onClick={() => setDeleteTarget({ id: subject.id, name: subject.name })}
                    className="p-2 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors shrink-0"
                    title="Smazat předmět"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Smazat předmět</AlertDialogTitle>
              <AlertDialogDescription>
                Opravdu chcete smazat předmět &bdquo;{deleteTarget?.name}&ldquo;?{" "}
                {(counts.get(deleteTarget?.id ?? "")?.plans ?? 0) > 0 && "Smažou se i jeho tematické plány. "}
                Lekce zůstanou v záložce Lekce i ve třídách, jen nebudou mít předmět.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Zrušit</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => {
                  if (deleteTarget) {
                    deleteSubject.mutate(deleteTarget.id, {
                      onSuccess: () => toast({ title: "Předmět smazán." }),
                      onError: (err) => toast({ title: "Chyba při mazání", description: err.message, variant: "destructive" }),
                    });
                  }
                  setDeleteTarget(null);
                }}
              >
                Smazat
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </AppLayout>
  );
}
