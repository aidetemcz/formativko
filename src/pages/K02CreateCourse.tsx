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
import { MAX_PLAN_FILES, planFilesOf, useAssignPlanToClass, useCourse, useCourses, useCreateCourse, useUpdateCourse, type PlanFile } from "@/hooks/useCourses";
import { FilterChip } from "@/components/shared/FilterChip";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
  const [subjectOpen, setSubjectOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [files, setFiles] = useState<PlanFile[]>([]);

  useEffect(() => {
    if (existingCourse) {
      setName(existingCourse.name);
      setSelectedClassId(existingCourse.class_id);
      setSelectedSubjectId(existingCourse.subject_id);
      setFiles(planFilesOf(existingCourse));
    }
  }, [existingCourse]);

  /** Up to MAX_PLAN_FILES files; several can be picked at once. */
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (picked.length === 0) return;
    const room = MAX_PLAN_FILES - files.length;
    if (picked.length > room) toast({ title: `Plán může mít nejvýš ${MAX_PLAN_FILES} souborů`, description: room > 0 ? `Nahraji jen ${room}.` : undefined });
    setUploading(true);
    try {
      if (!user) throw new Error("Nahrání souboru vyžaduje přihlášení.");
      const added: PlanFile[] = [];
      for (const file of picked.slice(0, Math.max(room, 0))) {
        const path = buildUploadPath(user.id, file.name);
        const { error } = await supabase.storage.from("course-files").upload(path, file);
        if (error) throw error;
        added.push({ name: file.name, path });
      }
      setFiles((prev) => [...prev, ...added]);
    } catch (err) {
      toast({ title: "Chyba při nahrávání", description: err instanceof Error ? err.message : undefined, variant: "destructive" });
    } finally {
      setUploading(false);
    }
  };

  const createNewSubject = () => {
    const n = newSubjectName.trim();
    if (!n) return;
    createSubject.mutate(
      { name: n },
      {
        onSuccess: (data) => {
          setSelectedSubjectId(data.id);
          setNewSubjectName("");
          setSubjectOpen(false);
        },
        onError: (e) => toast({ title: "Předmět se nepodařilo vytvořit", description: e.message, variant: "destructive" }),
      },
    );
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
          files,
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
          files,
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
                  <FilterChip key={c.id} label={c.name} active={selectedClassId === c.id} onToggle={() => setSelectedClassId(selectedClassId === c.id ? null : c.id)} />
                ))
              )}
            </div>
          </div>

          {/* Subject */}
          <div>
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide block mb-2">Předmět</label>
            <div className="flex flex-wrap gap-2">
              {subjects.map((sub) => (
                <FilterChip
                  key={sub.id}
                  label={sub.name}
                  active={selectedSubjectId === sub.id}
                  onToggle={() => setSelectedSubjectId(selectedSubjectId === sub.id ? null : sub.id)}
                />
              ))}
              <button
                type="button"
                onClick={() => setSubjectOpen(true)}
                aria-label="Nový předmět"
                title="Nový předmět"
                className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-border px-3.5 py-1 text-sm text-sidebar-foreground transition-colors hover:border-foreground hover:text-foreground"
              >
                <Plus className="h-4 w-4" />
                {subjects.length === 0 ? "Vytvořit první předmět" : "Nový předmět"}
              </button>
            </div>
          </div>

          {/* Files of the plan */}
          <div>
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide block mb-2">
              Soubory s plánem (nepovinné, nejvýš {MAX_PLAN_FILES})
            </label>
            <div className="space-y-2">
              {files.map((f) => (
                <div key={f.path} className="flex items-center gap-3 rounded-xl border border-border bg-card p-3">
                  <span className="flex-1 truncate text-sm">{f.name}</span>
                  <button
                    type="button"
                    aria-label={`Odebrat ${f.name}`}
                    onClick={() => setFiles((prev) => prev.filter((x) => x.path !== f.path))}
                    className="rounded p-1 text-muted-foreground transition-colors hover:text-destructive"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
              {files.length < MAX_PLAN_FILES && (
                <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-border bg-card p-4 transition-colors hover:border-primary/30">
                  <Upload className="h-5 w-5 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">
                    {uploading ? "Nahrávání…" : files.length === 0 ? "Nahrát tematický plán (PDF, DOC, XLS…)" : "Přidat další soubor"}
                  </span>
                  <input
                    type="file"
                    multiple
                    className="hidden"
                    onChange={handleFileUpload}
                    disabled={uploading}
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.odt,.ods,.txt,.csv"
                  />
                </label>
              )}
            </div>
          </div>

          <div>
            <Button size="lg" onClick={handleSave} disabled={isPending || uploading}>
              {isPending ? "Ukládání…" : isEdit ? "Uložit změny" : "Vytvořit plán"}
            </Button>
          </div>
        </div>
      </div>
      <Dialog open={subjectOpen} onOpenChange={setSubjectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nový předmět</DialogTitle>
          </DialogHeader>
          <Input
            aria-label="Název předmětu"
            autoFocus
            placeholder="Např. Prvouka"
            value={newSubjectName}
            onChange={(e) => setNewSubjectName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && createNewSubject()}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setSubjectOpen(false)}>
              Zrušit
            </Button>
            <Button onClick={createNewSubject} disabled={!newSubjectName.trim() || createSubject.isPending}>
              Vytvořit předmět
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
