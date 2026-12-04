-- v3 phase 2: pedagogical model, level scales and the teacher's preferences
-- (zadání v3 kap. 5.2).
--
-- 1. Level scales. A criterion is graded either on JČTÚ (Vysvědčení JINAK:
--    J < C < T < U) or on Eduvia (D < C < BM < BP < A < Z). The scale is kept
--    on the criterion and on every assessment, because the code `C` exists in
--    both scales and means something else in each: a level is never read
--    without its scale. The column is `level_scale`; `evaluation_criteria.scale`
--    already holds the pupil sentences for each step (jsonb).
--    A criterion gets its scale from the teacher's model when it is created
--    (the app sets it); changing the preference later rewrites nothing.
-- 2. Preferences on `profiles`: model, school, school types, subjects and
--    classes taught, default tone/length and audience of evaluations, how
--    materials address pupils, the teacher's photo.
--
-- Safe to run more than once. Existing rows become `jctu`, so a teacher with
-- Vysvědčení JINAK sees no change.

-- =============================================================================
-- 1. Scales
-- =============================================================================

alter table public.evaluation_criteria
  add column if not exists level_scale text not null default 'jctu';

alter table public.evaluation_criteria drop constraint if exists evaluation_criteria_level_scale_check;
alter table public.evaluation_criteria
  add constraint evaluation_criteria_level_scale_check check (level_scale in ('jctu', 'eduvia'));

-- The pupil sentences, when present, cover every step of the criterion's scale.
alter table public.evaluation_criteria drop constraint if exists evaluation_criteria_scale_shape;
alter table public.evaluation_criteria add constraint evaluation_criteria_scale_shape check (
  scale is null
  or (
    jsonb_typeof(scale) = 'object'
    and (
      (level_scale = 'jctu' and scale ?& array['J', 'C', 'T', 'U'])
      or (level_scale = 'eduvia' and scale ?& array['D', 'C', 'BM', 'BP', 'A', 'Z'])
    )
  )
);

alter table public.criterion_assessments
  add column if not exists level_scale text not null default 'jctu';

alter table public.criterion_assessments drop constraint if exists criterion_assessments_level_check;
alter table public.criterion_assessments drop constraint if exists criterion_assessments_level_scale_check;
alter table public.criterion_assessments add constraint criterion_assessments_level_scale_check check (
  (level_scale = 'jctu' and level in ('J', 'C', 'T', 'U'))
  or (level_scale = 'eduvia' and level in ('D', 'C', 'BM', 'BP', 'A', 'Z'))
);

-- An assessment always takes the scale of its criterion, whoever writes it
-- (the app, the QR endpoint with the service role, the legacy mirror below).
-- Security definer so the lookup works for the service role and the teacher
-- alike; it reads one column of the criterion and nothing else.
create or replace function public.assessment_takes_criterion_scale()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  s text;
begin
  select c.level_scale into s from public.evaluation_criteria c where c.id = new.criterion_id;
  if s is not null then
    new.level_scale := s;
  end if;
  return new;
end;
$$;

drop trigger if exists assessment_takes_criterion_scale on public.criterion_assessments;
create trigger assessment_takes_criterion_scale
  before insert or update of criterion_id, level, level_scale on public.criterion_assessments
  for each row execute function public.assessment_takes_criterion_scale();

-- A criterion's scale can change only while nobody has a level on it.
create or replace function public.criterion_scale_locked()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.level_scale is distinct from old.level_scale
     and exists (select 1 from public.criterion_assessments ca where ca.criterion_id = new.id) then
    raise exception 'Škálu kritéria nejde změnit, už jsou u něj zapsané úrovně.';
  end if;
  return new;
end;
$$;

drop trigger if exists criterion_scale_locked on public.evaluation_criteria;
create trigger criterion_scale_locked
  before update of level_scale on public.evaluation_criteria
  for each row execute function public.criterion_scale_locked();

-- The view gains the scale (new columns go last, so the view can be replaced).
create or replace view public.current_criterion_levels
with (security_invoker = true) as
select distinct on (student_id, criterion_id, source)
       id,
       teacher_id,
       student_id,
       criterion_id,
       source,
       level,
       assessed_at,
       lesson_id,
       proof_id,
       exit_ticket_id,
       confirmed_by_teacher,
       level_scale
  from public.criterion_assessments
 order by student_id, criterion_id, source, assessed_at desc, created_at desc;

-- The legacy goal levels speak JČTÚ only: mirror them onto JČTÚ criteria and
-- leave Eduvia criteria alone (phase 3 drops the old table and this trigger).
create or replace function public.mirror_goal_level_to_criteria()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  code text;
begin
  if tg_op = 'DELETE' then
    delete from public.criterion_assessments ca
     using public.evaluation_criteria c
     where c.goal_id = old.goal_id
       and ca.criterion_id = c.id
       and ca.student_id = old.student_id
       and ca.source = 'teacher'
       and ca.note like 'Převedeno z úrovně cíle:%';
    return old;
  end if;

  code := public.legacy_level_to_jctu(new.level, public.goal_level_names(new.goal_id));
  if code is not null then
    insert into public.criterion_assessments
      (teacher_id, student_id, criterion_id, level, source, assessed_at, note)
    select new.teacher_id, new.student_id, c.id, code, 'teacher', now(),
           'Převedeno z úrovně cíle: ' || new.level
      from public.evaluation_criteria c
     where c.goal_id = new.goal_id
       and c.level_scale = 'jctu';
  end if;
  return new;
end;
$$;

-- =============================================================================
-- 2. Teacher's preferences
-- =============================================================================

alter table public.profiles
  add column if not exists pedagogical_model text not null default 'vysvedceni_jinak',
  add column if not exists school text not null default '',
  -- zs1 = ZŠ 1. stupeň, zs2 = ZŠ 2. stupeň, ss = SŠ; more than one is fine.
  add column if not exists school_types text[] not null default '{}',
  -- The teacher's own subjects and classes they teach (prefill the generator).
  add column if not exists taught_subject_ids uuid[] not null default '{}',
  add column if not exists taught_class_ids uuid[] not null default '{}',
  -- Default sliders of the evaluation generator: {tone, length}.
  add column if not exists evaluation_defaults jsonb not null default '{}'::jsonb,
  -- Who an evaluation is written for: the pupil or the parents.
  add column if not exists evaluation_audience text not null default 'zak',
  -- How printed and online materials address pupils: ty (default) or vy.
  add column if not exists pupil_address text not null default 'ty',
  -- Path in the proof-files bucket: <teacher id>/avatar
  add column if not exists avatar_path text;

alter table public.profiles drop constraint if exists profiles_pedagogical_model_check;
alter table public.profiles
  add constraint profiles_pedagogical_model_check check (pedagogical_model in ('vysvedceni_jinak', 'eduvia'));

alter table public.profiles drop constraint if exists profiles_school_types_check;
alter table public.profiles
  add constraint profiles_school_types_check check (school_types <@ array['zs1', 'zs2', 'ss']::text[]);

alter table public.profiles drop constraint if exists profiles_evaluation_audience_check;
alter table public.profiles
  add constraint profiles_evaluation_audience_check check (evaluation_audience in ('zak', 'rodice'));

alter table public.profiles drop constraint if exists profiles_pupil_address_check;
alter table public.profiles
  add constraint profiles_pupil_address_check check (pupil_address in ('ty', 'vy'));

alter table public.profiles drop constraint if exists profiles_evaluation_defaults_shape;
alter table public.profiles
  add constraint profiles_evaluation_defaults_shape check (jsonb_typeof(evaluation_defaults) = 'object');
