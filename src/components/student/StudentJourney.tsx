import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Loader2, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { ListSkeleton } from "@/components/shared/ListSkeleton";
import { LevelChip } from "@/components/shared/LevelChip";
import { useToast } from "@/hooks/use-toast";
import { useProfile } from "@/hooks/useProfile";
import type { Student } from "@/hooks/useStudents";
import {
  useConceptNames,
  useJourneyNote,
  useKeyCompetences,
  useSaveJourneyNote,
  useStudentJourney,
  useSuggestJourneyNote,
} from "@/hooks/useStudentJourney";
import { competencesOnJourney, criteriaToImprove, masteredCriteria, type CriterionOnJourney, type JourneyLesson } from "@/lib/journey";
import { currentPeriod } from "@/constants/schoolYear";
import { MK_LEVEL_LABELS } from "@/lib/taxonomy";

const MAP_SUBJECT = /matemat|informat/i;

function CriterionLine({ c }: { c: CriterionOnJourney }) {
  return (
    <li className="flex items-start gap-2 text-sm">
      <LevelChip level={c.teacher} scale={c.scale} className="mt-0.5 shrink-0" />
      <span>
        {c.text}
        <Link to={`/lekce/${c.lessonId}`} className="block text-xs text-muted-foreground hover:underline">
          {c.lessonTitle}
        </Link>
      </span>
    </li>
  );
}

function Timeline({ lessons }: { lessons: JourneyLesson[] }) {
  return (
    <ol className="space-y-3">
      {lessons.map((l) => (
        <li key={l.id} className="rounded-lg border p-3">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <Link to={`/lekce/${l.id}`} className="font-medium hover:underline">
              {l.title}
            </Link>
            <span className="text-xs text-muted-foreground">
              {[l.subject, l.className, l.date ? new Date(l.date).toLocaleDateString("cs-CZ") : l.month].filter(Boolean).join(" · ")}
            </span>
          </div>
          {l.pupilGoal && <p className="mt-0.5 text-sm text-muted-foreground">{l.pupilGoal}</p>}
          {l.goalLevel && l.goalLevel >= 5 && (
            <p className="mt-1 text-xs text-muted-foreground">
              Cíl na úrovni {l.goalLevel} {MK_LEVEL_LABELS[l.goalLevel]}: úrovně popisují kvalitu reflexe, ne pocity žáka.
            </p>
          )}
          {l.criteria.length > 0 && (
            <ul className="mt-2 space-y-1">
              {l.criteria.map((c) => (
                <li key={c.id} className="flex items-start gap-2 text-sm">
                  <span className="mt-0.5 inline-flex shrink-0 items-center gap-1">
                    <LevelChip level={c.teacher} scale={c.scale} />
                    {c.self && (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title="Sebehodnocení žáka">
                        žák <LevelChip level={c.self} scale={c.scale} className="h-5 min-w-5" />
                      </span>
                    )}
                  </span>
                  <span>{c.text}</span>
                </li>
              ))}
            </ul>
          )}
          {l.proofs.length > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              Důkazy:{" "}
              {l.proofs.map((p, i) => (
                <span key={p.id}>
                  {i > 0 && ", "}
                  {p.title}
                </span>
              ))}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

function Concepts({ lessons }: { lessons: JourneyLesson[] }) {
  const bySubject = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const l of lessons) {
      if (!MAP_SUBJECT.test(l.subject) || l.conceptIds.length === 0) continue;
      const set = m.get(l.subject) ?? new Set<string>();
      l.conceptIds.forEach((id) => set.add(id));
      m.set(l.subject, set);
    }
    return [...m].map(([subject, ids]) => ({ subject, ids: [...ids] }));
  }, [lessons]);
  if (bySubject.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Koncepty z mapy</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {bySubject.map((s) => (
          <ConceptChips key={s.subject} subject={s.subject} ids={s.ids} />
        ))}
        <p className="text-xs text-muted-foreground">Mapa konceptů je opora, ne ověřená pravda.</p>
      </CardContent>
    </Card>
  );
}

function ConceptChips({ subject, ids }: { subject: string; ids: string[] }) {
  const { data: concepts = [] } = useConceptNames(subject, ids);
  return (
    <div>
      <p className="mb-1 text-xs text-muted-foreground">{subject}</p>
      <div className="flex flex-wrap gap-1">
        {concepts.map((c) => (
          <Badge key={c.id} variant="secondary">
            {c.nazev}
          </Badge>
        ))}
      </div>
    </div>
  );
}

function JourneyNoteCard({ studentId, hasOpen }: { studentId: string; hasOpen: boolean }) {
  const { toast } = useToast();
  const { data: note } = useJourneyNote(studentId);
  const suggest = useSuggestJourneyNote();
  const save = useSaveJourneyNote();
  const [text, setText] = useState("");
  useEffect(() => setText(note?.text ?? ""), [note]);

  const ask = () =>
    suggest.mutate(
      { studentId, period: currentPeriod(new Date()).label },
      {
        onSuccess: (t) => !t && toast({ title: "Žák má u všech hodnocených kritérií zvládnutou úroveň" }),
        onError: (e) => toast({ title: "Shrnutí se nepodařilo napsat", description: e.message, variant: "destructive" }),
      },
    );

  return (
    <div className="mt-3 space-y-2 border-t pt-3">
      {note ? (
        <>
          <div className="flex items-center gap-2">
            <Badge variant={note.status === "approved" ? "secondary" : "outline"}>
              {note.status === "approved" ? "Schváleno" : "Návrh od Buddyho"}
            </Badge>
            <span className="text-xs text-muted-foreground">{note.period}</span>
          </div>
          <Textarea value={text} onChange={(e) => setText(e.target.value)} className="min-h-[5rem]" aria-label="Shrnutí cesty učení" />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={save.isPending}
              onClick={() => save.mutate({ id: note.id, studentId, text, status: "approved" }, { onSuccess: () => toast({ title: "Shrnutí schváleno" }) })}
            >
              <Check />
              {note.status === "approved" ? "Uložit" : "Schválit"}
            </Button>
            <Button size="sm" variant="outline" onClick={ask} disabled={suggest.isPending || !hasOpen}>
              {suggest.isPending ? <Loader2 className="animate-spin" /> : <Sparkles />}
              Napsat znovu
            </Button>
          </div>
        </>
      ) : (
        <Button size="sm" variant="brand" onClick={ask} disabled={suggest.isPending || !hasOpen}>
          {suggest.isPending ? <Loader2 className="animate-spin" /> : <Sparkles />}
          Navrhnout shrnutí
        </Button>
      )}
      <p className="text-xs text-muted-foreground">Shrnutí je pracovní poznámka pro vás. Buddy ho píše pod přezdívkou žáka.</p>
    </div>
  );
}

/**
 * Cesta učení (zadání v3 kap. 5.7): timeline of taught lessons, key
 * competences the lessons developed, what the pupil masters, where to move
 * on (with a summary the teacher approves) and the map concepts. Teacher only.
 */
export function StudentJourney({ student }: { student: Student }) {
  const { profile } = useProfile();
  const { data: lessons = [], isLoading } = useStudentJourney(student.id);
  // RVP ZV competences do not apply to SŠ yet (zadání v3, otevřený bod 9.4).
  const secondary = profile?.pedagogical_model === "eduvia";
  const { data: categories = [] } = useKeyCompetences(!secondary);
  const mastered = useMemo(() => masteredCriteria(lessons), [lessons]);
  const toImprove = useMemo(() => criteriaToImprove(lessons), [lessons]);
  const competences = useMemo(() => competencesOnJourney(lessons, categories), [lessons, categories]);

  if (isLoading) return <ListSkeleton count={3} />;
  if (lessons.length === 0) {
    return (
      <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground">
        Cesta učení se ukáže, až v žákově třídě označíte první lekce jako probrané.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Co už zvládá</CardTitle>
          </CardHeader>
          <CardContent>
            {mastered.length === 0 ? (
              <p className="text-sm text-muted-foreground">Zatím žádné kritérium s úrovní „zvládá“ od vás.</p>
            ) : (
              <ul className="space-y-2">
                {mastered.map((c) => (
                  <CriterionLine key={c.id} c={c} />
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Kde se posunout</CardTitle>
          </CardHeader>
          <CardContent>
            {toImprove.length === 0 ? (
              <p className="text-sm text-muted-foreground">U hodnocených kritérií není nic pod úrovní „zvládá“.</p>
            ) : (
              <ul className="space-y-2">
                {toImprove.map((c) => (
                  <CriterionLine key={c.id} c={c} />
                ))}
              </ul>
            )}
            <JourneyNoteCard studentId={student.id} hasOpen={toImprove.length > 0} />
          </CardContent>
        </Card>
      </div>

      {!secondary && categories.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Klíčové kompetence</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="mb-3 text-sm text-muted-foreground">Kolik lekcí kterou kompetenci rozvíjelo a co v nich žák ukázal. Nejde o skóre kompetence.</p>
            <ul className="space-y-2">
              {competences.map((c) => (
                <li key={c.category.code} className="text-sm">
                  <details>
                    <summary className="cursor-pointer">
                      <span className="font-medium">{c.category.name.replace(/^Klíčová kompetence /, "Kompetence ")}</span>
                      <span className="text-muted-foreground">
                        {" "}
                        · {c.lessons.length === 0 ? "zatím žádná lekce" : `${c.lessons.length} ${c.lessons.length === 1 ? "lekce" : c.lessons.length < 5 ? "lekce" : "lekcí"}`}
                      </span>
                    </summary>
                    {c.category.parts.length > 0 && (
                      <p className="mt-1 text-xs text-muted-foreground">{c.category.parts.map((p) => p.name).join(" · ")}</p>
                    )}
                    {c.criteria.length > 0 && (
                      <ul className="mt-2 space-y-1.5 pl-1">
                        {c.criteria.map((cr) => (
                          <CriterionLine key={cr.id} c={cr} />
                        ))}
                      </ul>
                    )}
                  </details>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Concepts lessons={lessons} />

      <Card>
        <CardHeader>
          <CardTitle>Časová osa</CardTitle>
        </CardHeader>
        <CardContent>
          <Timeline lessons={lessons} />
        </CardContent>
      </Card>
    </div>
  );
}
