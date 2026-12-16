import { useState, useMemo } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { AppBreadcrumb } from "@/components/layout/AppBreadcrumb";
import { SearchBar } from "@/components/shared/SearchBar";
import { ClassFilterBar } from "@/components/shared/ClassFilterBar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Link, useNavigate } from "react-router-dom";
import { Trash2, Plus } from "lucide-react";
import { useStudent, useStudentSeats, useDeleteStudent, getStudentDisplayName } from "@/hooks/useStudents";
import { PupilNameEditor, PupilNicknameEditor } from "@/components/student/PupilNameEditor";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NeedsBadges } from "@/components/student/NeedsBadges";
import { PupilChallengeChoice, StudentNeedsCard } from "@/components/student/StudentNeedsCard";
import { StudentJourney } from "@/components/student/StudentJourney";
import { useStudentClasses } from "@/hooks/useClasses";
import { useProofsForStudent, useDeleteProof } from "@/hooks/useProofs";
import { StudentLevels } from "@/components/student/StudentLevels";
import { StudentEvaluations } from "@/components/student/StudentEvaluations";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useParams } from "react-router-dom";
import { useToast } from "@/hooks/use-toast";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { usePageTitle } from "@/hooks/usePageTitle";

export default function B02StudentProfileDetail() {
  usePageTitle("Detail žáka");
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { data: student, isLoading } = useStudent(id);
  const { data: studentClasses = [] } = useStudentClasses(id);
  const { data: proofs = [] } = useProofsForStudent(id);
  const { data: seats = [] } = useStudentSeats(id);
  const [tab, setTab] = useState(() => (new URLSearchParams(window.location.search).get("zalozka") === "cesta" ? "cesta" : "prehled"));
  const deleteStudent = useDeleteStudent();
  const deleteProof = useDeleteProof();

  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Record<string, string[]>>({});
  const toggleFilter = (group: string, option: string) => {
    setFilters((prev) => {
      const current = prev[group] || [];
      return {
        ...prev,
        [group]: current.includes(option)
          ? current.filter((o) => o !== option)
          : [...current, option],
      };
    });
  };

  const filteredProofs = useMemo(() => {
    let result = [...proofs];
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (p) => p.title.toLowerCase().includes(q) || (p.note || "").toLowerCase().includes(q)
      );
    }
    const selectedTypes = filters["Typ důkazu"] || [];
    if (selectedTypes.length > 0) {
      const typeMap: Record<string, string> = { Text: "text", Hlas: "voice", Foto: "camera", Soubor: "file" };
      const types = selectedTypes.map((t) => typeMap[t]).filter(Boolean);
      result = result.filter((p) => types.includes(p.type));
    }
    return result;
  }, [proofs, search, filters]);

  const handleDeleteStudent = async () => {
    if (!id) return;
    try {
      await deleteStudent.mutateAsync(id);
      toast({ title: "Profil žáka smazán" });
      navigate(studentClasses[0] ? `/tridy/${studentClasses[0].id}` : "/tridy");
    } catch (err) {
      console.error("Chyba při mazání", err);
      toast({ title: "Chyba při mazání", variant: "destructive" });
    }
  };

  const handleDeleteProof = async (proofId: string) => {
    try {
      await deleteProof.mutateAsync(proofId);
      toast({ title: "Důkaz smazán" });
    } catch (err) {
      console.error("Chyba při mazání důkazu", err);
      toast({ title: "Chyba při mazání důkazu", variant: "destructive" });
    }
  };

  if (isLoading || !student) {
    return <AppLayout><div className="text-center py-12 text-muted-foreground">Načítání…</div></AppLayout>;
  }

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto">
        <AppBreadcrumb
          items={[
            { label: "Třídy", href: "/tridy" },
            ...(studentClasses[0] ? [{ label: studentClasses[0].name, href: `/tridy/${studentClasses[0].id}` }] : []),
            { label: getStudentDisplayName(student) },
          ]}
        />

        <div className="mb-6 flex flex-wrap items-start gap-4">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <PupilNameEditor student={student} />
              {studentClasses.map((c) => (
                <Badge key={c.id} variant="secondary">
                  {c.name}
                </Badge>
              ))}
              <NeedsBadges pupil={student} />
            </div>
            <PupilNicknameEditor student={student} />
            {seats.length > 0 && (
              <p className="text-sm text-muted-foreground">
                {seats
                  .map((st) => `${st.courses?.name ? `${st.courses.name}: ` : ""}${st.seat_row + 1}. řada, ${st.seat_col + 1}. místo`)
                  .join(" · ")}
              </p>
            )}
          </div>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <button className="p-2 hover:bg-destructive/10 rounded-lg" title="Smazat žáka">
                <Trash2 className="h-4 w-4 text-destructive" />
              </button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Smazat profil žáka?</AlertDialogTitle>
                <AlertDialogDescription>
                  Tím smažete profil {getStudentDisplayName(student)} a všechna související data. Tuto akci nelze vrátit zpět.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Zrušit</AlertDialogCancel>
                <AlertDialogAction onClick={handleDeleteStudent} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                  Smazat
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="mb-4">
            <TabsTrigger value="prehled">Přehled</TabsTrigger>
            <TabsTrigger value="cesta">Cesta učení</TabsTrigger>
          </TabsList>
          <TabsContent value="cesta">
            <StudentJourney student={student} />
          </TabsContent>
          <TabsContent value="prehled">
        <section className="mb-12 mt-6 space-y-4">
          <h2 className="text-lg font-medium">Potřeby ve výuce</h2>
          <PupilChallengeChoice student={student} />
          <StudentNeedsCard student={student} />
        </section>

        <div className="mb-12 grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Sebehodnocení žáka</CardTitle>
            </CardHeader>
            <CardContent>
              <StudentLevels studentId={student.id} source="self" />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Vaše hodnocení</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <StudentLevels studentId={student.id} source="teacher" />
              <div className="space-y-2">
                <h3 className="text-sm font-medium text-muted-foreground">Slovní hodnocení</h3>
                <StudentEvaluations studentId={student.id} />
              </div>
            </CardContent>
          </Card>
        </div>

        <h2 className="mb-3 text-lg font-medium">Důkazy o učení</h2>
        <div className="flex items-center gap-3 mb-4">
          <div className="flex-1">
            <SearchBar placeholder="Hledat důkaz..." value={search} onChange={setSearch} />
          </div>
          <Button asChild size="sm" className="gap-1">
            <Link to={`/student-profiles/${student.id}/add-proof`}>
              <Plus className="h-4 w-4" />
              Přidat důkaz
            </Link>
          </Button>
        </div>

        <ClassFilterBar
          vertical
          groups={[{ label: "Typ důkazu", options: ["Text", "Hlas", "Foto", "Soubor"] }]}
          selectedValues={filters}
          onToggle={toggleFilter}
        />

        {filteredProofs.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            {proofs.length === 0 ? "Zatím žádné důkazy o učení." : "Žádné důkazy neodpovídají vyhledávání."}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredProofs.map((proof) => (
              <div key={proof.id} className="flex items-start gap-2">
                <Link
                  to={
                    proof.type === "file" || proof.type === "camera" || proof.type === "voice"
                      ? `/student-profiles/${student.id}/proof-file/${proof.id}`
                      : `/student-profiles/${student.id}/proof/${proof.id}`
                  }
                  className="flex-1 block p-4 rounded-xl bg-card border border-border hover:border-primary/30 hover:shadow-sm transition-all"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <h3 className="font-medium text-foreground truncate">{proof.title}</h3>
                      <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{proof.note}</p>
                      <div className="flex items-center gap-2 mt-2 flex-wrap">
                        <span className="text-xs text-muted-foreground">{proof.date}</span>
                        <Badge variant="outline" className="text-xs capitalize">{proof.type}</Badge>
                      </div>
                    </div>
                  </div>
                </Link>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <button className="p-2 mt-3 hover:bg-destructive/10 rounded-lg shrink-0" title="Smazat důkaz">
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Smazat důkaz o učení?</AlertDialogTitle>
                      <AlertDialogDescription>
                        Tím smažete „{proof.title}". Tuto akci nelze vrátit zpět.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Zrušit</AlertDialogCancel>
                      <AlertDialogAction onClick={() => handleDeleteProof(proof.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                        Smazat
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            ))}
          </div>
        )}
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
