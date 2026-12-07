import { useEffect, useMemo, useState } from "react";
import { Check, Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { invokeAi } from "@/lib/ai";
import { LevelChip } from "@/components/shared/LevelChip";
import { getScale } from "@/constants/scales";
import { useProfile } from "@/hooks/useProfile";
import { gradeFromClassName } from "@/constants/schoolYear";
import { lessonScale, useSaveLessonCriteria, type CriterionDraft, type LessonDetail } from "@/hooks/usePlanLessons";

/** One lesson, one criterion with one scale (teacher's decision 7. 12. 2026); older lessons keep theirs. */
export const MAX_CRITERIA = 1;

function draftsFrom(lesson: LessonDetail): CriterionDraft[] {
  return lesson.criteria.map((c) => ({
    teacher: c.teacher_text || c.description,
    pupil: c.pupil_text ?? "",
    scale: c.scale ?? null,
    svp_variants: c.svp_variants ?? [],
  }));
}

interface GeneratedCriterion {
  teacher: string;
  pupil: string;
  scale: Record<string, string>;
  svp_variants: { need: string; text: string; reason?: string }[];
}

/**
 * The goal's criteria in two versions — for the teacher and for the pupil with
 * its sentence for every step of the scale (J/Č/T/Ú, or D…Z with Eduvia;
 * zadání kap. 4.3, v3 kap. 5.2). Proposed by prompts 02 + 03, edited
 * and saved by the teacher.
 */
export function CriteriaEditor({ lesson }: { lesson: LessonDetail }) {
  const { toast } = useToast();
  const save = useSaveLessonCriteria();
  const { scale: teacherScale } = useProfile();
  // A lesson keeps the scale of its existing criteria; new ones follow the teacher's model.
  const levelScale = lessonScale(lesson.criteria, teacherScale);
  const scale = getScale(levelScale);
  const saved = useMemo(() => draftsFrom(lesson), [lesson]);
  const [drafts, setDrafts] = useState<CriterionDraft[]>(saved);
  const [notes, setNotes] = useState("");
  const [svpNeeds, setSvpNeeds] = useState("");
  const [asking, setAsking] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);

  useEffect(() => setDrafts(saved), [saved]);

  const dirty = JSON.stringify(drafts) !== JSON.stringify(saved);
  const goal = lesson.goal;

  const update = (i: number, patch: Partial<CriterionDraft>) =>
    setDrafts((prev) => prev.map((d, j) => (j === i ? { ...d, ...patch } : d)));

  const updateScale = (i: number, code: string, text: string) =>
    setDrafts((prev) =>
      prev.map((d, j) => {
        if (j !== i) return d;
        const empty = Object.fromEntries(scale.levels.map((l) => [l.code, ""]));
        return { ...d, scale: { ...empty, ...(d.scale ?? {}), [code]: text } };
      }),
    );

  const suggest = async () => {
    if (!goal) return;
    if (drafts.some((d) => d.teacher.trim()) && !window.confirm("Nahradit současné kritérium novým návrhem?")) return;
    setAsking(true);
    const { data, error } = await invokeAi<{ criteria: GeneratedCriterion[]; warnings?: string[] }>("generate-criteria", {
      body: {
        goal: goal.title,
        level: goal.mk_level,
        process: goal.mk_process,
        dimension: goal.mk_dimension,
        successCriterion: goal.success_criterion,
        scale: levelScale,
        grade: gradeFromClassName(lesson.courses?.classes?.name),
        subject: lesson.courses?.subjects?.name,
        notes,
        svpNeeds: svpNeeds.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean),
      },
    });
    setAsking(false);
    if (error) {
      toast({ title: "Kritéria se nepodařilo navrhnout", description: error.message, variant: "destructive" });
      return;
    }
    setWarnings(data?.warnings ?? []);
    setDrafts(
      (data?.criteria ?? []).map((c) => ({
        teacher: c.teacher,
        pupil: c.pupil,
        scale: c.scale,
        svp_variants: c.svp_variants ?? [],
      })),
    );
  };

  const persist = async () => {
    if (!goal) return;
    const cleaned = drafts.filter((d) => d.teacher.trim());
    const removing = lesson.criteria.length - cleaned.length;
    if (removing > 0 && !window.confirm("Odebraná kritéria se smažou i s úrovněmi, které k nim žáci mají. Pokračovat?")) return;
    try {
      await save.mutateAsync({
        lessonId: lesson.id,
        goalId: goal.id,
        existingIds: lesson.criteria.map((c) => c.id),
        levelScale,
        criteria: cleaned.map((d) => ({ ...d, teacher: d.teacher.trim(), pupil: d.pupil.trim() })),
      });
      toast({ title: "Kritéria uložena" });
    } catch (e) {
      toast({ title: "Kritéria se nepodařilo uložit", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    }
  };

  if (!goal) {
    return <p className="text-sm text-muted-foreground">Kritéria navrhnete, až bude mít lekce uložený cíl.</p>;
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 rounded-lg bg-muted/50 p-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="criteria-notes">Poznámky pro návrh (nepovinné)</Label>
          <Input id="criteria-notes" className="mt-1.5" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="criteria-svp">Varianty pro SVP (zkušební, nepovinné)</Label>
          <Input
            id="criteria-svp"
            className="mt-1.5"
            placeholder="např. dyslexie, ADHD — bez jmen žáků"
            value={svpNeeds}
            onChange={(e) => setSvpNeeds(e.target.value)}
          />
        </div>
        <div className="sm:col-span-2">
          <Button variant="brand" onClick={suggest} disabled={asking}>
            {asking ? <Loader2 className="animate-spin" /> : <Sparkles />}
            {drafts.length > 0 ? "Navrhnout znovu" : "Navrhnout kritérium"}
          </Button>
        </div>
      </div>

      {warnings.length > 0 && (
        <div className="rounded-lg border border-brand/30 bg-brand-soft/40 p-3 text-sm">
          <p className="mb-1 font-medium">Na co si dát pozor</p>
          <ul className="list-disc space-y-0.5 pl-5">
            {warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {drafts.length > 0 && (
        <Tabs defaultValue="teacher">
          <TabsList>
            <TabsTrigger value="teacher">Pro učitele</TabsTrigger>
            <TabsTrigger value="pupil">Pro žáky</TabsTrigger>
          </TabsList>

          <TabsContent value="teacher" className="space-y-3">
            {drafts.map((d, i) => (
              <div key={i} className="flex items-start gap-2">
                <span className="w-5 pt-2 text-right text-sm text-muted-foreground">{i + 1}.</span>
                <Textarea
                  aria-label={`Kritérium ${i + 1} pro učitele`}
                  className="min-h-[60px] flex-1"
                  value={d.teacher}
                  onChange={(e) => update(i, { teacher: e.target.value })}
                />
                <Button variant="ghost" size="icon" title="Odebrat kritérium" onClick={() => setDrafts((p) => p.filter((_, j) => j !== i))}>
                  <Trash2 />
                </Button>
              </div>
            ))}
          </TabsContent>

          <TabsContent value="pupil" className="space-y-5">
            {drafts.map((d, i) => (
              <div key={i} className="space-y-2">
                <div className="flex items-start gap-2">
                  <span className="w-5 pt-2 text-right text-sm text-muted-foreground">{i + 1}.</span>
                  <Textarea
                    aria-label={`Kritérium ${i + 1} pro žáky`}
                    className="min-h-[50px] flex-1"
                    placeholder="Jak kritérium přečte žák"
                    value={d.pupil}
                    onChange={(e) => update(i, { pupil: e.target.value })}
                  />
                </div>
                <div className="ml-7 space-y-1.5">
                  {scale.levels.map((l) => (
                    <div key={l.code} className="flex items-center gap-2">
                      <LevelChip level={l.code} scale={levelScale} />
                      <Input
                        aria-label={`${l.label}, kritérium ${i + 1}`}
                        className="h-8 flex-1 text-sm"
                        placeholder={l.pupil}
                        value={d.scale?.[l.code] ?? ""}
                        onChange={(e) => updateScale(i, l.code, e.target.value)}
                      />
                    </div>
                  ))}
                </div>
                {d.svp_variants.length > 0 && (
                  <div className="ml-7 rounded-lg border border-dashed p-2 text-xs text-muted-foreground">
                    {d.svp_variants.map((v, j) => (
                      <p key={j}>
                        <span className="font-medium">{v.need}:</span> {v.text}
                        {v.reason && <span className="block italic">Proč: {v.reason}</span>}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </TabsContent>
        </Tabs>
      )}

      <div className="flex flex-wrap gap-2">
        {drafts.length < MAX_CRITERIA && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDrafts((p) => [...p, { teacher: "", pupil: "", scale: null, svp_variants: [] }])}
          >
            <Plus />
            Přidat kritérium
          </Button>
        )}
        {dirty && (
          <Button onClick={persist} disabled={save.isPending}>
            {save.isPending ? <Loader2 className="animate-spin" /> : <Check />}
            {drafts.length > 1 ? "Uložit kritéria" : "Uložit kritérium"}
          </Button>
        )}
      </div>
    </div>
  );
}
