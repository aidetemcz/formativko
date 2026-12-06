-- v3 phase 6: individual goals and criteria for pupils with support measures
-- and gifted pupils (zadání v3 kap. 5.8).
--
-- lesson_individualizations: one row per lesson × pupil.
-- * goal_teacher / goal_pupil  an individual goal, only when needed (empty =
--                              the shared goal stays)
-- * criteria  [{criterion_id, teacher_text, pupil_text, scale_texts, reason}]
--             reworded criteria; the pupil's levels are still written to the
--             original criterion_id, so the semafor keeps working. The
--             individual wording only changes what the pupil sees (exit
--             ticket, progress book, online).
-- * support_notes  notes for the teacher on how to do it in the lesson
-- * catalog_cards  codes of the Katalog PO cards used (kept, never quoted to
--                  the teacher)
-- * ai_draft       the model's proposal as it came, for comparison
-- * approved_at    set when the teacher approves; until then it is a draft
--
-- Safe to run more than once.

create table if not exists public.lesson_individualizations (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  goal_teacher text not null default '',
  goal_pupil text not null default '',
  criteria jsonb not null default '[]'::jsonb,
  support_notes text not null default '',
  catalog_cards text[] not null default '{}',
  ai_draft jsonb,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (lesson_id, student_id)
);

alter table public.lesson_individualizations drop constraint if exists lesson_individualizations_criteria_shape;
alter table public.lesson_individualizations
  add constraint lesson_individualizations_criteria_shape check (jsonb_typeof(criteria) = 'array');

create index if not exists lesson_individualizations_student_idx on public.lesson_individualizations (student_id);

alter table public.lesson_individualizations enable row level security;

drop policy if exists "Teachers manage own individualizations" on public.lesson_individualizations;
create policy "Teachers manage own individualizations" on public.lesson_individualizations
  for all
  using (teacher_id = auth.uid())
  with check (
    teacher_id = auth.uid()
    and exists (select 1 from public.lessons l where l.id = lesson_id and l.teacher_id = auth.uid())
    and exists (select 1 from public.students s where s.id = student_id and s.teacher_id = auth.uid())
  );

drop trigger if exists update_lesson_individualizations_updated_at on public.lesson_individualizations;
create trigger update_lesson_individualizations_updated_at
  before update on public.lesson_individualizations
  for each row execute function public.update_updated_at_column();
