-- v3 phase 5: the pupil's profile — needs in teaching and the learning
-- journey (zadání v3 kap. 5.7).
--
-- students:
-- * support_groups  groups of the Katalog podpůrných opatření, at most two:
--                   pas, mp, nks, sp, zp, tp, szn, spuch, vzo
-- * support_level   stupeň podpory 1–5 (from the ŠPZ recommendation)
-- * gifted          nadaný žák
-- * task_approach   default estimate of how the pupil meets a task:
--                   nizka_sebeduvera | bezna_podpora | zvidavost
--                   (confidence belongs to a task, not to the child; the
--                   pupil never sees it)
-- * notes           stay; they go to AI only when ticked for that call
-- The old svp / svp_details are converted and dropped: diagnoses are not to
-- be stored, so the old free text moves into the teacher's notes, where the
-- teacher can rewrite it into a group and a level.
-- To AI goes only the nickname, the group codes, the level and the approach.
--
-- student_journey_notes: the AI summary of a pupil's journey ("Kde se
-- posunout") for a period, draft until the teacher approves it.
--
-- Safe to run more than once.

alter table public.students
  add column if not exists support_groups text[] not null default '{}',
  add column if not exists support_level int,
  add column if not exists gifted boolean not null default false,
  add column if not exists task_approach text;

alter table public.students drop constraint if exists students_support_groups_check;
alter table public.students add constraint students_support_groups_check check (
  support_groups <@ array['pas', 'mp', 'nks', 'sp', 'zp', 'tp', 'szn', 'spuch', 'vzo']::text[]
  and cardinality(support_groups) <= 2
);

alter table public.students drop constraint if exists students_support_level_check;
alter table public.students
  add constraint students_support_level_check check (support_level is null or support_level between 1 and 5);

alter table public.students drop constraint if exists students_task_approach_check;
alter table public.students add constraint students_task_approach_check check (
  task_approach is null or task_approach in ('nizka_sebeduvera', 'bezna_podpora', 'zvidavost')
);

-- Old SVP → notes (only while the old columns still exist).
do $$
begin
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'students' and column_name = 'svp'
  ) then
    update public.students
       set notes = trim(both from concat_ws(
             E'\n\n',
             nullif(notes, ''),
             'Z verze 2: žák měl označené speciální vzdělávací potřeby'
               || case when coalesce(svp_details, '') <> '' then ': ' || rtrim(trim(svp_details), '.') || '.' else '.' end
               || ' Doplňte skupinu a stupeň podpory v kartě Potřeby ve výuce a tuto poznámku upravte (diagnózu sem nepište).'
           ))
     where svp = true;
    alter table public.students drop column svp;
    alter table public.students drop column if exists svp_details;
  end if;
end $$;

create table if not exists public.student_journey_notes (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  -- e.g. "1. pololetí 2026/27"
  period text not null default '',
  text text not null default '',
  status text not null default 'draft' check (status in ('draft', 'approved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists student_journey_notes_student_idx
  on public.student_journey_notes (student_id, created_at desc);

alter table public.student_journey_notes enable row level security;

drop policy if exists "Teachers manage own journey notes" on public.student_journey_notes;
create policy "Teachers manage own journey notes" on public.student_journey_notes
  for all
  using (teacher_id = auth.uid())
  with check (
    teacher_id = auth.uid()
    and exists (select 1 from public.students s where s.id = student_id and s.teacher_id = auth.uid())
  );

drop trigger if exists update_student_journey_notes_updated_at on public.student_journey_notes;
create trigger update_student_journey_notes_updated_at
  before update on public.student_journey_notes
  for each row execute function public.update_updated_at_column();
