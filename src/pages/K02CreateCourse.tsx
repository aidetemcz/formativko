import { useState, useEffect } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { FilterSelect } from "@/components/shared/FilterSelect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Plus, Upload, X } from "lucide-react";
import { useClasses } from "@/hooks/useClasses";
import { useSubjects, useCreateSubject } from "@/hooks/useSubjects";
import { useAssignPlanToClass, useCourse, useCourses, useCreateCourse, useUpdateCourse } from "@/hooks/useCourses";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { buildUploadPath } from "@/lib/storage";
import { usePageTitle } from "@/hooks/usePageTitle";

export default function K02CreateCourse() {
  usePageTitle("Tematický plán");
  const { courseId } = useParams<{ courseId: string }>();
  const isEdit = !!courseId;
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user } = useAuth();
  const { data: classes = [] } = useClasses();
  const { data: subjects = [] } = useSubjects();
  const createSubject = useCreateSubject();
  const { data: existingCourse } = useCourse(isEdit ? courseId : undefined);
  const createCourse = useCreateCourse();
  const updateCourse = useUpdateCourse();

  const [name, setName] = useState("");
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  // A plan started from a subject page arrives with ?predmet=<id>.
  const [searchParams] = useSearchParams();
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(searchParams.get("predmet"));
  const duplicate = useAssignPlanToClass();
  const { data: plans = [] } = useCourses();
  // "Vycházet z plánu": a new plan with the same lessons (?z=<plan id> preselects it).
  const [sourceId, setSourceId] = useState(searchParams.get("z") ?? "");
  const source = plans.find((p) => p.id === sourceId);
  const sameClass = !!source && source.class_id === selectedClassId;
  useEffect(() => {
    if (source && !selectedSubjectId) setSelectedSubjectId(source.subject_id);
  }, [source, selectedSubjectId]);
  const [newSubjectName, setNewSubjectName] = useState("");
  const [uploading, setUploading] = useState(false);
  const [planFileName, setPlanFileName] = useState<string | null>(null);
  const [planFileUrl, setPlanFileUrl] = useState<string | null>(null);

  useEffect(() => {
    if (existingCourse) {
      setName(existingCourse.name);
      setSelectedClassId(existingCourse.class_id);
      setSelectedSubjectId(existingCourse.subject_id);
      setPlanFileName(existingCourse.thematic_plan_file_name);
      setPlanFileUrl(existingCourse.thematic_plan_file_url);
    }
  }, [existingCourse]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      if (!user) throw new Error("Nahrání souboru vyžaduje přihlášení.");
      const path = buildUploadPath(user.id, file.name);
      const { error } = await supabase.storage
        .from("course-files")
        .upload(path, file);
      if (error) throw error;

      setPlanFileName(file.name);
      setPlanFileUrl(path);
      toast({ title: "Soubor nahrán" });
    } catch (err) {
      toast({ title: "Chyba při nahrávání", description: err instanceof Error ? err.message : undefined, variant: "destructive" });
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveFile = () => {
    setPlanFileName(null);
    setPlanFileUrl(null);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      toast({ title: "Zadejte název plánu", variant: "destructive" });
      return;
    }
    if (!selectedClassId) {
      toast({ title: "Vyberte třídu", variant: "destructive" });
      return;
    }
    if (!selectedSubjectId) {
      toast({ title: "Vyberte předmět", variant: "destructive" });
      return;
    }

    try {
      if (isEdit) {
        await updateCourse.mutateAsync({
          id: courseId!,
          name: name.trim(),
          classId: selectedClassId,
          subjectId: selectedSubjectId,
          thematicPlanFileName: planFileName,
          thematicPlanFileUrl: planFileUrl,
        });
        toast({ title: "Plán upraven" });
        navigate(`/plany/${courseId}`);
      } else if (source) {
        if (sameClass) {
          toast({ title: "Zvolte jinou třídu", description: "Tahle třída už lekce plánu má.", variant: "destructive" });
          return;
        }
        const id = await duplicate.mutateAsync({ courseId: source.id, classId: selectedClassId, subjectId: selectedSubjectId, name: name.trim() });
        toast({ title: "Plán vytvořen ze zvoleného plánu" });
        navigate(`/plany/${id}`);
      } else {
        const course = await createCourse.mutateAsync({
          name: name.trim(),
          classId: selectedClassId,
          subjectId: selectedSubjectId,
          thematicPlanFileName: planFileName,
          thematicPlanFileUrl: planFileUrl,
        });
        toast({ title: "Plán vytvořen" });
        navigate(`/plany/${course.id}`);
      }
    } catch (err) {
      console.error("Course save error:", err);
      toast({ title: "Chyba při ukládání", description: err instanceof Error ? err.message : undefined, variant: "destructive" });
    }
  };

  const isPending = createCourse.isPending || updateCourse.isPending || duplicate.isPending;

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto">
        <PageHeader
          breadcrumbs={[{ label: "Tematické plány", href: "/plany" }, { label: isEdit ? "Upravit plán" : "Nový plán" }]}
          title={isEdit ? "Upravit tematický plán" : "Nový tematický plán"}
          help="Tematický plán patří jednomu předmětu a jedné třídě. Můžete začít prázdný, nebo vyjít z plánu, který už máte (loňský nebo z paralelky): nový plán dostane stejné lekce ve stejném pořadí."
        />

        <div className="space-y-6">
          {!isEdit && plans.length > 0 && (
            <div>
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide block mb-2">Vycházet z plánu</label>
              <FilterSelect
                label="Vycházet z plánu"
                value={sourceId || "none"}
                onChange={(v) => {
                  const id = v === "none" ? "" : v;
                  setSourceId(id);
                  const p = plans.find((x) => x.id === id);
                  if (p) setSelectedSubjectId(p.subject_id);
                }}
                options={[
                  { value: "none", label: "Ne, začít s prázdným plánem" },
                  ...plans.map((p) => ({ value: p.id, label: [p.name, p.subjects?.name, p.classes?.name].filter(Boolean).join(" · ") })),
                ]}
                className=""
              />
              {source && (
                <p className="text-sm text-muted-foreground mt-2">
                  Nový plán dostane stejné lekce ve stejném pořadí jako „{source.name}“, všechny jako naplánované. Lekce jsou sdílené,
                  úprava lekce se projeví v obou plánech. Lekce, které už vybraná třída má, se přeskočí.
                </p>
              )}
              {sameClass && (
                <p className="text-sm text-foreground mt-2">
                  Vybraná třída už lekce tohoto plánu má, nový plán by zůstal prázdný. Zvolte jinou třídu, nebo lekce pro tuto třídu
                  zkopírujte v záložce Lekce.
                </p>
              )}
            </div>
          )}

          {/* Name */}
          <div>
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide block mb-2">Název plánu</label>
            <Input
              placeholder="Např. Matematika 5.A 2026/27"
              className="bg-card"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          {/* Class */}
          <div>
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide block mb-2">Třída</label>
            <div className="flex flex-wrap gap-2">
              {classes.length === 0 ? (
                <p className="text-sm text-muted-foreground">Zatím nemáte žádné třídy.</p>
              ) : (
                classes.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setSelectedClassId(c.id)}
                    className={`px-4 py-2 rounded-full text-sm font-medium border transition-colors ${
                      selectedClassId === c.id
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-muted-foreground hover:border-primary/30"
                    }`}
                  >
                    {c.name}
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Subject */}
          <div>
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide block mb-2">Předmět</label>
            {subjects.length > 0 ? (
              <>
                <div className="flex flex-wrap gap-2">
                  {subjects.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => setSelectedSubjectId(s.id)}
                      className={`px-4 py-2 rounded-full text-sm font-medium border transition-colors ${
                        selectedSubjectId === s.id
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-muted-foreground hover:border-primary/30"
                      }`}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground mt-3 mb-1.5">Nebo vytvořte nový předmět:</p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground mb-2">Zatím nemáte žádné předměty. Vytvořte svůj první:</p>
            )}
            <div className="flex items-center gap-2">
              <Input
                placeholder="Název předmětu..."
                className="bg-card flex-1"
                value={newSubjectName}
                onChange={(e) => setNewSubjectName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (newSubjectName.trim()) {
                      createSubject.mutate({ name: newSubjectName.trim() }, {
                        onSuccess: (data) => {
                          setSelectedSubjectId(data.id);
                          setNewSubjectName("");
                        },
                      });
                    }
                  }
                }}
              />
              <Button
                variant="outline"
                size="sm"
                disabled={!newSubjectName.trim() || createSubject.isPending}
                onClick={() => {
                  if (newSubjectName.trim()) {
                    createSubject.mutate({ name: newSubjectName.trim() }, {
                      onSuccess: (data) => {
                        setSelectedSubjectId(data.id);
                        setNewSubjectName("");
                      },
                    });
                  }
                }}
              >
                {createSubject.isPending ? "..." : "Vytvořit"}
              </Button>
            </div>
          </div>

          {/* Thematic plan upload */}
          <div>
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide block mb-2">Soubor s plánem (nepovinné)</label>
            {planFileName ? (
              <div className="flex items-center gap-3 p-3 rounded-xl bg-card border border-border">
                <span className="text-sm flex-1 truncate">{planFileName}</span>
                <button
                  onClick={handleRemoveFile}
                  className="p-1 rounded text-muted-foreground hover:text-destructive transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <label className="flex items-center gap-3 p-4 rounded-xl border border-dashed border-border bg-card hover:border-primary/30 transition-colors cursor-pointer">
                <Upload className="h-5 w-5 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">
                  {uploading ? "Nahrávání..." : "Nahrát tematický plán (PDF, DOC, ...)"}
                </span>
                <input
                  type="file"
                  className="hidden"
                  onChange={handleFileUpload}
                  disabled={uploading}
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.odt,.ods,.txt"
                />
              </label>
            )}
          </div>

          <Button className="w-full" size="lg" onClick={handleSave} disabled={isPending}>
            {isPending ? "Ukládání…" : isEdit ? "Uložit změny" : "Vytvořit plán"}
          </Button>
        </div>
      </div>
    </AppLayout>
  );
}
