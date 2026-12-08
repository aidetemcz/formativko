import { useState, useMemo } from "react";
import { PrintMenu } from "@/components/print/PrintMenu";
import { AppLayout } from "@/components/layout/AppLayout";
import { AppBreadcrumb } from "@/components/layout/AppBreadcrumb";
import { SearchBar } from "@/components/shared/SearchBar";
import { ClassFilterBar } from "@/components/shared/ClassFilterBar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Link, useNavigate } from "react-router-dom";
import { Pencil, Trash2, Plus, Heart, MessageCircle, BookOpen, AlertCircle, StickyNote, Target, Check, Minus } from "lucide-react";
import {
  COMMUNICATION_OPTIONS,
  LEARNING_STYLE_OPTIONS,
  parseCommaSeparated,
  toCommaSeparated,
  getOptionLabels,
} from "@/constants/studentProfile";
import { useStudent, useStudentSeats, useUpdateStudent, useDeleteStudent, getStudentDisplayName, isDuplicateNickname } from "@/hooks/useStudents";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NeedsBadges } from "@/components/student/NeedsBadges";
import { StudentNeedsCard } from "@/components/student/StudentNeedsCard";
import { StudentJourney } from "@/components/student/StudentJourney";
import { classColorClasses, pupilInitials } from "@/constants/classColors";
import { cn } from "@/lib/utils";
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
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
  const updateStudent = useUpdateStudent();
  const deleteStudent = useDeleteStudent();
  const deleteProof = useDeleteProof();

  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Record<string, string[]>>({});
  const [editOpen, setEditOpen] = useState(false);
  const [editFirst, setEditFirst] = useState("");
  const [editLast, setEditLast] = useState("");
  const [editNickname, setEditNickname] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editInterests, setEditInterests] = useState("");
  const [editCommPrefs, setEditCommPrefs] = useState<string[]>([]);
  const [editCommOther, setEditCommOther] = useState("");
  const [editLearningStyles, setEditLearningStyles] = useState<string[]>([]);
  const [editLearningOther, setEditLearningOther] = useState("");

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

  const handleEditOpen = () => {
    if (student) {
      setEditFirst(student.first_name);
      setEditLast(student.last_name);
      setEditNickname(student.nickname ?? "");
      setEditNotes(student.notes ?? "");
      setEditInterests(student.interests ?? "");
      const commValues = parseCommaSeparated(student.communication_preferences ?? "");
      const knownCommValues: string[] = COMMUNICATION_OPTIONS.map((o) => o.value);
      setEditCommPrefs(commValues.filter((v) => knownCommValues.includes(v)));
      setEditCommOther(commValues.filter((v) => !knownCommValues.includes(v)).join(", "));
      const learnValues = parseCommaSeparated(student.learning_styles ?? "");
      const knownLearnValues: string[] = LEARNING_STYLE_OPTIONS.map((o) => o.value);
      setEditLearningStyles(learnValues.filter((v) => knownLearnValues.includes(v)));
      setEditLearningOther(learnValues.filter((v) => !knownLearnValues.includes(v)).join(", "));
      setEditOpen(true);
    }
  };

  const handleEditSave = async () => {
    if (!id || !editFirst.trim() || !editLast.trim()) return;
    const commOtherValues = editCommOther.split(",").map((s) => s.trim()).filter(Boolean);
    const allCommPrefs = toCommaSeparated([...editCommPrefs, ...commOtherValues]);
    const learnOtherValues = editLearningOther.split(",").map((s) => s.trim()).filter(Boolean);
    const allLearnStyles = toCommaSeparated([...editLearningStyles, ...learnOtherValues]);
    try {
      await updateStudent.mutateAsync({
        id,
        first_name: editFirst.trim(),
        last_name: editLast.trim(),
        // Left empty, the database generates a fresh nickname.
        nickname: editNickname.trim(),
        notes: editNotes,
        interests: editInterests,
        communication_preferences: allCommPrefs,
        learning_styles: allLearnStyles,
      });
      toast({ title: "Profil žáka upraven" });
      setEditOpen(false);
    } catch (err) {
      console.error("Chyba při úpravě", err);
      toast({
        title: "Chyba při úpravě",
        description: isDuplicateNickname(err) ? "Tuto přezdívku už má jiný žák. Zvolte prosím jinou." : undefined,
        variant: "destructive",
      });
    }
  };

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
          {/* Pupils have no photo: initials in the class's colour (zadání v3 kap. 5.7). */}
          <span
            className={cn(
              "flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-lg font-medium",
              classColorClasses(studentClasses[0]?.id),
            )}
            aria-hidden
          >
            {pupilInitials(student.first_name, student.last_name)}
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-3xl font-light md:text-[2.125rem] md:leading-tight">{getStudentDisplayName(student)}</h1>
              {studentClasses.map((c) => (
                <Badge key={c.id} variant="secondary">
                  {c.name}
                </Badge>
              ))}
              <NeedsBadges pupil={student} />
            </div>
            {student.nickname && (
              <p className="text-sm text-muted-foreground">
                Přezdívka: <span className="font-medium text-foreground">{student.nickname}</span> · Pod přezdívkou žáka vidí AI.
                Jméno nikdy neopouští aplikaci.
              </p>
            )}
            {seats.length > 0 && (
              <p className="text-sm text-muted-foreground">
                {seats
                  .map((st) => `${st.courses?.name ? `${st.courses.name}: ` : ""}${st.seat_row + 1}. řada, ${st.seat_col + 1}. místo`)
                  .join(" · ")}
              </p>
            )}
          </div>
          <div className="flex gap-1">
            {studentClasses[0] && <PrintMenu classId={studentClasses[0].id} studentId={student.id} />}
            <button onClick={handleEditOpen} className="p-2 hover:bg-accent rounded-lg" title="Upravit jméno">
              <Pencil className="h-4 w-4 text-muted-foreground" />
            </button>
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
        </div>

        <Dialog open={editOpen} onOpenChange={setEditOpen}>
          <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Upravit profil žáka</DialogTitle>
            </DialogHeader>
            <div className="space-y-5">
              {/* Jméno */}
              <div className="space-y-2">
                <Input placeholder="Jméno" value={editFirst} onChange={(e) => setEditFirst(e.target.value)} />
                <Input placeholder="Příjmení" value={editLast} onChange={(e) => setEditLast(e.target.value)} />
              </div>

              {/* Přezdívka */}
              <div>
                <label htmlFor="student-nickname" className="text-xs font-medium text-muted-foreground uppercase tracking-wide block mb-2">Přezdívka</label>
                <Input
                  id="student-nickname"
                  placeholder="Nechte prázdné a aplikace vymyslí novou"
                  value={editNickname}
                  onChange={(e) => setEditNickname(e.target.value)}
                />
                <p className="text-xs text-muted-foreground mt-1.5">Pod přezdívkou žáka vidí AI. Jméno nikdy neopouští aplikaci.</p>
              </div>

              {/* Zájmy a motivace */}
              <div>
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide block mb-2">Zájmy a motivace</label>
                <Textarea
                  placeholder="Co žáka baví, co ho motivuje k učení…"
                  className="min-h-[60px] bg-card"
                  value={editInterests}
                  onChange={(e) => setEditInterests(e.target.value)}
                />
              </div>

              {/* Komunikační preference */}
              <div>
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide block mb-2">Komunikační preference</label>
                <div className="space-y-2">
                  {COMMUNICATION_OPTIONS.map((opt) => (
                    <label key={opt.value} className="flex items-center gap-2 cursor-pointer select-none">
                      <Checkbox
                        checked={editCommPrefs.includes(opt.value)}
                        onCheckedChange={(checked) =>
                          setEditCommPrefs((prev) =>
                            checked ? [...prev, opt.value] : prev.filter((v) => v !== opt.value)
                          )
                        }
                      />
                      <span className="text-sm">{opt.label}</span>
                    </label>
                  ))}
                </div>
                <Input
                  placeholder="Jiné…"
                  className="mt-2"
                  value={editCommOther}
                  onChange={(e) => setEditCommOther(e.target.value)}
                />
              </div>

              {/* Preferované styly učení */}
              <div>
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide block mb-2">Preferované styly učení</label>
                <div className="space-y-2">
                  {LEARNING_STYLE_OPTIONS.map((opt) => (
                    <label key={opt.value} className="flex items-center gap-2 cursor-pointer select-none">
                      <Checkbox
                        checked={editLearningStyles.includes(opt.value)}
                        onCheckedChange={(checked) =>
                          setEditLearningStyles((prev) =>
                            checked ? [...prev, opt.value] : prev.filter((v) => v !== opt.value)
                          )
                        }
                      />
                      <span className="text-sm">{opt.label}</span>
                    </label>
                  ))}
                </div>
                <Input
                  placeholder="Jiné…"
                  className="mt-2"
                  value={editLearningOther}
                  onChange={(e) => setEditLearningOther(e.target.value)}
                />
              </div>

              {/* Ostatní poznámky */}
              <div>
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide block mb-2">Ostatní poznámky</label>
                <Textarea
                  placeholder="Další poznámky k žákovi…"
                  className="min-h-[60px] bg-card"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditOpen(false)}>Zrušit</Button>
              <Button onClick={handleEditSave} disabled={updateStudent.isPending}>Uložit</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="mb-4">
            <TabsTrigger value="prehled">Přehled</TabsTrigger>
            <TabsTrigger value="cesta">Cesta učení</TabsTrigger>
          </TabsList>
          <TabsContent value="cesta">
            <StudentJourney student={student} />
          </TabsContent>
          <TabsContent value="prehled">
        <Card className="mb-4">
          <CardHeader>
            <CardTitle>Potřeby ve výuce</CardTitle>
          </CardHeader>
          <CardContent>
            <StudentNeedsCard student={student} />
          </CardContent>
        </Card>

        {(() => {
          const commValues = parseCommaSeparated(student.communication_preferences ?? "");
          const commLabels = getOptionLabels(commValues, COMMUNICATION_OPTIONS);
          const learnValues = parseCommaSeparated(student.learning_styles ?? "");
          const learnLabels = getOptionLabels(learnValues, LEARNING_STYLE_OPTIONS);
          const hasProfile = student.interests || commValues.length > 0 || learnValues.length > 0 || student.notes;

          if (!hasProfile) {
            return (
              <div className="mb-4 p-4 rounded-xl bg-muted/50 border border-dashed border-border text-center">
                <p className="text-sm text-muted-foreground mb-2">Vyplňte profil žáka pro lepší hodnocení</p>
                <Button variant="outline" size="sm" onClick={handleEditOpen}>
                  <Pencil className="h-3.5 w-3.5 mr-1.5" />
                  Vyplnit profil
                </Button>
              </div>
            );
          }

          return (
            <div className="mb-4 p-4 rounded-xl bg-muted/50 border border-border space-y-2.5">
              {student.interests && (
                <div className="flex items-start gap-2">
                  <Heart className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                  <div>
                    <span className="text-xs font-medium text-muted-foreground">Zájmy a motivace</span>
                    <p className="text-sm">{student.interests}</p>
                  </div>
                </div>
              )}
              {commLabels.length > 0 && (
                <div className="flex items-start gap-2">
                  <MessageCircle className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                  <div>
                    <span className="text-xs font-medium text-muted-foreground">Komunikační preference</span>
                    <div className="flex flex-wrap gap-1 mt-0.5">
                      {commLabels.map((label) => (
                        <Badge key={label} variant="secondary" className="text-xs">{label}</Badge>
                      ))}
                    </div>
                  </div>
                </div>
              )}
              {learnLabels.length > 0 && (
                <div className="flex items-start gap-2">
                  <BookOpen className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                  <div>
                    <span className="text-xs font-medium text-muted-foreground">Preferované styly učení</span>
                    <div className="flex flex-wrap gap-1 mt-0.5">
                      {learnLabels.map((label) => (
                        <Badge key={label} variant="secondary" className="text-xs">{label}</Badge>
                      ))}
                    </div>
                  </div>
                </div>
              )}
              {student.notes && (
                <div className="flex items-start gap-2">
                  <StickyNote className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                  <div>
                    <span className="text-xs font-medium text-muted-foreground">Ostatní poznámky</span>
                    <p className="text-sm">{student.notes}</p>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        <div className="mb-4 grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Úrovně u kritérií</CardTitle>
            </CardHeader>
            <CardContent>
              <StudentLevels studentId={student.id} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Předešlá hodnocení</CardTitle>
            </CardHeader>
            <CardContent>
              <StudentEvaluations studentId={student.id} />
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
