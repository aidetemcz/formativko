import { hasNeeds } from "@/constants/supportNeeds";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { Json } from "@/integrations/supabase/types";
import { fetchLessonDetail, lessonScale, saveLessonCriteria, saveLessonFlow, saveLessonGoal } from "@/hooks/usePlanLessons";
import { invokeAi } from "@/lib/ai";
import { flowAsText } from "@/lib/lessonFlow";
import { designAsText, flowFromDesign } from "@/lib/lessonDesign";
import { draftIndividualization } from "@/hooks/useIndividualizations";
import {
  snapshotChanges,
  snapshotOf,
  withTitleAndMonth,
  type BuddyContext,
  type BuddyMessage,
  type LessonSnapshot,
  type Proposal,
  type ProposalStatus,
  type SearchHit,
} from "@/lib/buddy";

export interface BuddyConversation {
  id: string;
  title: string;
  context: BuddyContext | Record<string, never>;
  updated_at: string;
}

export function useBuddyConversations(limit = 8) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["buddy_conversations", limit],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("buddy_conversations")
        .select("id, title, context, updated_at")
        .order("updated_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return data as unknown as BuddyConversation[];
    },
    enabled: !!user,
  });
}

export function useBuddyConversation(id: string | null) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["buddy_conversation", id],
    queryFn: async () => {
      const [{ data: conv, error: e1 }, { data: messages, error: e2 }] = await Promise.all([
        supabase.from("buddy_conversations").select("id, title, context, updated_at").eq("id", id!).maybeSingle(),
        supabase
          .from("buddy_messages")
          .select("id, role, content, data, created_at")
          .eq("conversation_id", id!)
          .in("role", ["user", "assistant"])
          .order("created_at"),
      ]);
      if (e1) throw e1;
      if (e2) throw e2;
      return { conversation: conv as unknown as BuddyConversation | null, messages: (messages ?? []) as unknown as BuddyMessage[] };
    },
    enabled: !!user && !!id,
  });
}

export function useDeleteConversation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("buddy_conversations").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["buddy_conversations"] }),
  });
}

/** Direct results while the teacher types (zadání kap. 5.2, bod 1). */
export function useSearchEverything(query: string) {
  const { user } = useAuth();
  const q = query.trim();
  return useQuery({
    queryKey: ["search_everything", q],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("search_everything", { q, per_kind: 4 });
      if (error) throw error;
      return (data ?? []) as SearchHit[];
    },
    enabled: !!user && q.length >= 2,
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  });
}

// ─── Saving what Buddy proposed ──────────────────────────────────────────────

/**
 * Bring a lesson to `target` through the same writes the lesson page uses, and
 * record the change in the lesson's history so it can be undone.
 */
export async function applyLessonSnapshot(
  teacherId: string,
  lessonId: string,
  target: LessonSnapshot,
  changedBy: "teacher" | "buddy",
  summary: string,
): Promise<void> {
  const lesson = await fetchLessonDetail(lessonId);
  const before = snapshotOf(lesson);
  const changes = snapshotChanges(before, target);

  if (Object.keys(changes.info).length > 0) {
    const { error } = await supabase.from("lessons").update(changes.info).eq("id", lessonId);
    if (error) throw error;
  }
  let goalId = lesson.goal?.id ?? null;
  if (changes.goal) {
    goalId = await saveLessonGoal(teacherId, { lesson, goalId, teacher: changes.goal.teacher, pupil: changes.goal.pupil });
  }
  if (changes.criteria) {
    if (!goalId) throw new Error("Lekce nemá cíl, ke kterému by šla kritéria uložit.");
    await saveLessonCriteria({
      goalId,
      existingIds: lesson.criteria.map((c) => c.id),
      levelScale: lessonScale(lesson.criteria, target.level_scale ?? "jctu"),
      criteria: changes.criteria.map((c, i) => ({
        teacher: c.teacher,
        pupil: c.pupil,
        scale: c.scale ?? null,
        svp_variants: lesson.criteria[i]?.svp_variants ?? [],
      })),
    });
  }
  const { error } = await supabase.from("lesson_revisions").insert({
    lesson_id: lessonId,
    teacher_id: teacherId,
    changed_by: changedBy,
    summary,
    before: before as unknown as Json,
    after: target as unknown as Json,
  });
  if (error) throw error;
}

async function createLessonFromSnapshot(teacherId: string, planId: string | null, target: LessonSnapshot, summary: string): Promise<string> {
  // Without a plan the lesson goes into the library, in no class (v3 kap. 5.3).
  let plan: { id: string | null; class_id: string | null; subject_id: string | null } = { id: null, class_id: null, subject_id: null };
  if (planId) {
    const { data, error: planErr } = await supabase.from("courses").select("id, class_id, subject_id").eq("id", planId).single();
    if (planErr) throw planErr;
    plan = data;
  }
  const { count } = planId
    ? await supabase.from("lessons").select("id", { count: "exact", head: true }).eq("course_id", planId)
    : { count: 0 };
  const { data: lesson, error } = await supabase
    .from("lessons")
    .insert({
      teacher_id: teacherId,
      course_id: plan.id,
      class_id: plan.class_id,
      subject_id: plan.subject_id,
      title: target.title,
      description: target.description,
      month: target.month,
      hours: target.hours,
      planned_activities: target.planned_activities,
      position: (count ?? 0) + 1,
      status: "ready",
    })
    .select("id")
    .single();
  if (error) throw error;
  if (target.goal) {
    // The new lesson starts empty; saving its goal and criteria goes the usual way.
    const detail = await fetchLessonDetail(lesson.id);
    const goalId = await saveLessonGoal(teacherId, { lesson: detail, goalId: null, teacher: target.goal.teacher, pupil: target.goal.pupil });
    if (target.criteria.length) {
      await saveLessonCriteria({
        goalId,
        existingIds: [],
        levelScale: target.level_scale ?? "jctu",
        criteria: target.criteria.map((c) => ({ teacher: c.teacher, pupil: c.pupil, scale: c.scale ?? null, svp_variants: [] })),
      });
    }
  }
  const { error: revErr } = await supabase.from("lesson_revisions").insert({
    lesson_id: lesson.id,
    teacher_id: teacherId,
    changed_by: "buddy",
    summary: summary || "Nová lekce od Tinyho",
    before: null,
    after: target as unknown as Json,
  });
  if (revErr) throw revErr;
  return lesson.id as string;
}

type LessonDraft = Extract<Proposal, { type: "lesson_draft" }>;

interface GoalFromLesson {
  goals?: {
    teacher: string;
    pupil: string;
    level: number | null;
    process: string | null;
    dimension: string | null;
    contexts: string[];
    success_criterion: string;
    competences: { name: string; evidence: string }[];
  }[];
  rvpOutcome?: string;
}

/** What saving a worked-out lesson managed to add; the lesson itself is always in. */
export interface DraftSaveResult {
  lessonId: string;
  goal: boolean;
  criteria: boolean;
  individualized: number;
}

/**
 * Save a lesson worked out in the chat into its plan or the library, then
 * fill in what the teacher was not asked about (teacher's decision
 * 9. 12. 2026): the RVP outcome and the goal (`formulate-goal`, mode
 * "lesson"), the criterion with its scale (`generate-criteria`) and, when the
 * plan's class has pupils with support groups or giftedness, a draft
 * individualization for each (`individualize`, notes not sent). Each step
 * that fails leaves the lesson saved; the teacher finishes it in the lesson.
 */
async function saveLessonDraft(teacherId: string, draft: LessonDraft, onStep?: (step: string) => void): Promise<DraftSaveResult> {
  const design = draft.design;
  if (!design) throw new Error("Tento starší návrh už uložit nejde. Požádejte Tinyho o nový.");
  let plan: { id: string | null; class_id: string | null; subject_id: string | null } = { id: null, class_id: null, subject_id: null };
  if (draft.plan_id) {
    const { data, error } = await supabase.from("courses").select("id, class_id, subject_id").eq("id", draft.plan_id).single();
    if (error) throw error;
    plan = data;
  }
  let subjectId = plan.subject_id;
  if (!subjectId && draft.lesson.subject_name.trim()) {
    const { data } = await supabase.from("subjects").select("id").ilike("name", draft.lesson.subject_name.trim()).limit(1);
    subjectId = data?.[0]?.id ?? null;
  }
  onStep?.("Ukládám lekci…");
  const { count } = plan.id ? await supabase.from("lessons").select("id", { count: "exact", head: true }).eq("course_id", plan.id) : { count: 0 };
  const text = designAsText(design);
  const flow = flowFromDesign(design, draft.lesson.minutes);
  const { data: lesson, error } = await supabase
    .from("lessons")
    .insert({
      teacher_id: teacherId,
      course_id: plan.id,
      class_id: plan.class_id,
      subject_id: subjectId,
      title: draft.lesson.title,
      topic: draft.lesson.topic,
      description: design.overview,
      hours: draft.lesson.minutes === 90 ? 2 : 1,
      planned_activities: text,
      position: (count ?? 0) + 1,
      status: "ready",
    })
    .select("id")
    .single();
  if (error) throw error;
  await saveLessonFlow(lesson.id, flow);
  const result: DraftSaveResult = { lessonId: lesson.id, goal: false, criteria: false, individualized: 0 };

  // The RVP outcome and the goal, from the lesson itself.
  onStep?.("Hledám výstup z RVP a píšu cíl…");
  const { data: written } = await invokeAi<GoalFromLesson>("formulate-goal", {
    body: { mode: "lesson", subject: draft.lesson.subject_name, grade: draft.lesson.grade, lesson: `${design.title}\n${text}` },
  });
  const goal = written?.goals?.[0];
  if (written?.rvpOutcome) await supabase.from("lessons").update({ rvp_outcome: written.rvpOutcome }).eq("id", lesson.id);
  let goalId: string | null = null;
  if (goal?.teacher) {
    const details = {
      mk_level: goal.level,
      mk_process: goal.process,
      mk_dimension: goal.dimension,
      learning_contexts: goal.contexts ?? [],
      success_criterion: goal.success_criterion ?? "",
      competences: goal.competences ?? [],
    };
    goalId = await saveLessonGoal(teacherId, { lesson: await fetchLessonDetail(lesson.id), goalId: null, teacher: goal.teacher, pupil: goal.pupil, details });
    result.goal = true;

    // The criterion and the pupils' scale.
    onStep?.("Píšu kritérium a škálu…");
    const { data: generated, error: aiError } = await invokeAi<{ criteria?: { teacher: string; pupil: string; scale: Record<string, string>; svp_variants?: unknown[] }[] }>(
      "generate-criteria",
      {
        body: {
          goal: goal.teacher,
          subject: draft.lesson.subject_name,
          grade: draft.lesson.grade,
          level: goal.level,
          process: goal.process,
          dimension: goal.dimension,
          successCriterion: goal.success_criterion,
          notes: `Lekce: ${design.overview}`,
          scale: draft.lesson.level_scale,
        },
      },
    );
    const criteria = (generated?.criteria ?? []).filter((c) => c.teacher?.trim()).slice(0, 1);
    if (!aiError && criteria.length) {
      await saveLessonCriteria({
        goalId,
        existingIds: [],
        levelScale: draft.lesson.level_scale,
        criteria: criteria.map((c) => ({ teacher: c.teacher, pupil: c.pupil, scale: c.scale, svp_variants: (c.svp_variants ?? []) as never })),
      });
      result.criteria = true;
    }
  }

  await supabase.from("lesson_revisions").insert({
    lesson_id: lesson.id,
    teacher_id: teacherId,
    changed_by: "buddy",
    summary: draft.summary || "Nová lekce od Tinyho",
    before: null,
    after: { title: draft.lesson.title, description: design.overview, month: null, hours: 1, planned_activities: text, goal: goal ? { teacher: goal.teacher, pupil: goal.pupil } : null, criteria: [] } as unknown as Json,
  });

  // Individual drafts for the class's pupils with needs; they need the criterion.
  if (result.criteria && plan.class_id) {
    const { data: rows } = await supabase.from("class_students").select("students(id, task_approach, needs_text)").eq("class_id", plan.class_id);
    const pupils = ((rows ?? []) as unknown as { students: { id: string; task_approach: string | null; needs_text: string | null } | null }[])
      .map((r) => r.students)
      .filter((p): p is { id: string; task_approach: string | null; needs_text: string | null } => !!p && hasNeeds(p));
    for (const [i, pupil] of pupils.entries()) {
      onStep?.(`Individualizuji pro žáky s podporou (${i + 1} z ${pupils.length})…`);
      try {
        await draftIndividualization(teacherId, lesson.id, pupil.id, false);
        result.individualized += 1;
      } catch {
        // The lesson page offers it again.
      }
    }
  }
  return result;
}

async function setProposalStatus(messageId: string, proposalId: string, status: ProposalStatus) {
  const { data, error } = await supabase.from("buddy_messages").select("data").eq("id", messageId).single();
  if (error) throw error;
  const current = (data?.data ?? {}) as { proposals?: Proposal[] };
  const proposals = (current.proposals ?? []).map((p) => (p.id === proposalId ? { ...p, status } : p));
  const { error: upErr } = await supabase
    .from("buddy_messages")
    .update({ data: { ...current, proposals } as unknown as Json })
    .eq("id", messageId);
  if (upErr) throw upErr;
}

function invalidateAfterSave(queryClient: ReturnType<typeof useQueryClient>) {
  for (const key of ["lesson_detail", "plan_lessons", "goals", "lesson_revisions", "buddy_conversation", "lesson_library"]) {
    queryClient.invalidateQueries({ queryKey: [key] });
  }
}

/** Save a proposal after the teacher clicked "Uložit" (zadání kap. 5.2, bod 3). Returns the lesson to open, if any. */
export function useSaveProposal() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      messageId,
      proposal,
      onStep,
      onDraftSaved,
    }: {
      messageId: string | null;
      proposal: Proposal;
      /** A lesson worked out in the chat: what is being filled in now. */
      onStep?: (step: string) => void;
      onDraftSaved?: (result: DraftSaveResult) => void;
    }): Promise<string | null> => {
      let lessonId: string | null = null;
      if (proposal.type === "lesson_update") {
        await applyLessonSnapshot(user!.id, proposal.lesson_id, proposal.after, "buddy", proposal.summary);
        lessonId = proposal.lesson_id;
      } else if (proposal.type === "lesson_create") {
        lessonId = await createLessonFromSnapshot(user!.id, proposal.plan_id, proposal.after, proposal.summary);
        if (proposal.flow) await saveLessonFlow(lessonId, proposal.flow);
      } else if (proposal.type === "lesson_draft" && proposal.lesson_id) {
        // The course for an existing lesson (its page's "Navrhnout průběh hodiny"): goal and criterion stay.
        if (!proposal.design) throw new Error("Tento starší návrh už uložit nejde. Požádejte Tinyho o nový.");
        onStep?.("Ukládám průběh do lekce…");
        await saveLessonFlow(proposal.lesson_id, flowFromDesign(proposal.design, proposal.lesson.minutes));
        const { error } = await supabase
          .from("lessons")
          .update({ planned_activities: designAsText(proposal.design) })
          .eq("id", proposal.lesson_id);
        if (error) throw error;
        lessonId = proposal.lesson_id;
      } else if (proposal.type === "lesson_draft") {
        const saved = await saveLessonDraft(user!.id, proposal, onStep);
        lessonId = saved.lessonId;
        onDraftSaved?.(saved);
      } else if (proposal.type === "lesson_flow") {
        await saveLessonFlow(proposal.lesson_id, proposal.flow);
        lessonId = proposal.lesson_id;
      } else if (proposal.type === "plan_update") {
        for (const item of proposal.items) {
          const current = snapshotOf(await fetchLessonDetail(item.lesson_id));
          await applyLessonSnapshot(user!.id, item.lesson_id, withTitleAndMonth(current, item.after), "buddy", proposal.summary);
        }
      }
      if (messageId) await setProposalStatus(messageId, proposal.id, "saved");
      return lessonId;
    },
    onSettled: () => invalidateAfterSave(queryClient),
  });
}

export function useDiscardProposal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ messageId, proposalId }: { messageId: string; proposalId: string }) =>
      setProposalStatus(messageId, proposalId, "discarded"),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["buddy_conversation"] }),
  });
}

// ─── Lesson history ──────────────────────────────────────────────────────────

export interface LessonRevision {
  id: string;
  changed_by: "teacher" | "buddy";
  summary: string;
  before: LessonSnapshot | null;
  after: LessonSnapshot;
  created_at: string;
}

export function useLessonRevisions(lessonId: string | undefined) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["lesson_revisions", lessonId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("lesson_revisions")
        .select("id, changed_by, summary, before, after, created_at")
        .eq("lesson_id", lessonId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as unknown as LessonRevision[];
    },
    enabled: !!user && !!lessonId,
  });
}

/** Undo one change: put the lesson back as it was before it. The undo is itself a history entry. */
export function useRevertRevision() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ lessonId, revision }: { lessonId: string; revision: LessonRevision }) => {
      if (!revision.before) throw new Error("Lekci vytvořil Tiny. Pokud ji nechcete, smažte ji.");
      await applyLessonSnapshot(user!.id, lessonId, revision.before, "teacher", `Vráceno: ${revision.summary}`.trim());
    },
    onSuccess: () => invalidateAfterSave(queryClient),
  });
}
