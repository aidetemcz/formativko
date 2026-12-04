-- v3 phase 3: the lesson library (zadání v3 kap. 5.3) and the end of the old
-- three-step goal scale.
--
-- 1. lesson_classes: one row = one lesson used in one class. It carries what
--    belongs to that class: the course (subject in that class, its plan and
--    seating), "probráno" (`status` planned | taught, `taught_on`) and the
--    position in that class's plan. A lesson can be in several classes;
--    editing the lesson shows everywhere.
--    `lessons.class_id` / `course_id` stay as the lesson's home (where it was
--    created; the goal's class still comes from it). Nothing reads "probráno"
--    or the class of a lesson from `lessons` any more.
-- 2. lessons: `topic` (theme from the thematic plan, for grouping) and
--    `status` now means draft | ready (old prepared/ongoing/past → ready; a
--    past lesson becomes `taught` in its class).
-- 3. self_assessment_sessions: `class_id` (each class gets its own QR) and
--    `kind` (self_assessment | evidence_only, the latter for phase 9).
-- 4. Functions: assign_lesson_to_class, copy_lesson (a plain copy or a
--    separate copy for one class, which takes that class's levels, tickets,
--    proofs and QR sessions with it), and search_everything reads classes
--    through lesson_classes.
-- 5. The old goal levels go: student_goal_levels, its mirror trigger and the
--    helper functions. Every level was mirrored into criterion_assessments.
--
-- Levels (criterion_assessments) do not change: they belong to the pupil,
-- the criterion and the lesson; the class follows from the pupil.
-- Safe to run more than once.

-- =============================================================================
-- 1. lesson_classes
-- =============================================================================

create table if not exists public.lesson_classes (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  course_id uuid references public.courses(id) on delete set null,
  status text not null default 'planned' check (status in ('planned', 'taught')),
  taught_on date,
  position int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (lesson_id, class_id)
);

create index if not exists lesson_classes_class_idx on public.lesson_classes (class_id);
create index if not exists lesson_classes_course_idx on public.lesson_classes (course_id, position);
create index if not exists lesson_classes_teacher_idx on public.lesson_classes (teacher_id);

alter table public.lesson_classes enable row level security;

drop policy if exists "Teachers manage own lesson classes" on public.lesson_classes;
create policy "Teachers manage own lesson classes" on public.lesson_classes
  for all
  using (teacher_id = auth.uid())
  with check (
    teacher_id = auth.uid()
    and exists (select 1 from public.lessons l where l.id = lesson_id and l.teacher_id = auth.uid())
    and exists (select 1 from public.classes c where c.id = class_id and c.teacher_id = auth.uid())
    and (course_id is null or exists (
      select 1 from public.courses co where co.id = course_id and co.teacher_id = auth.uid() and co.class_id = lesson_classes.class_id
    ))
  );

drop trigger if exists update_lesson_classes_updated_at on public.lesson_classes;
create trigger update_lesson_classes_updated_at
  before update on public.lesson_classes
  for each row execute function public.update_updated_at_column();

-- Existing lessons: their class becomes the first row (before the old status
-- is rewritten below).
insert into public.lesson_classes (teacher_id, lesson_id, class_id, course_id, status, taught_on, position)
select l.teacher_id,
       l.id,
       l.class_id,
       l.course_id,
       case when l.status = 'past' then 'taught' else 'planned' end,
       case when l.status = 'past' then l.date::date end,
       l.position
  from public.lessons l
 where l.class_id is not null
on conflict (lesson_id, class_id) do nothing;

-- A lesson created in a class (plan import, Buddy, the old pages) is placed
-- in that class straight away, so every place that creates lessons keeps
-- working.
create or replace function public.lesson_into_home_class()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.class_id is not null then
    insert into public.lesson_classes (teacher_id, lesson_id, class_id, course_id, position)
    values (new.teacher_id, new.id, new.class_id, new.course_id, new.position)
    on conflict (lesson_id, class_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists lesson_into_home_class on public.lessons;
create trigger lesson_into_home_class
  after insert on public.lessons
  for each row execute function public.lesson_into_home_class();

-- =============================================================================
-- 2. lessons: topic and draft/ready
-- =============================================================================

alter table public.lessons add column if not exists topic text not null default '';

alter table public.lessons drop constraint if exists lessons_status_check;
update public.lessons set status = 'ready' where status not in ('draft', 'ready');
alter table public.lessons alter column status set default 'ready';
alter table public.lessons
  add constraint lessons_status_check check (status in ('draft', 'ready'));

-- =============================================================================
-- 3. QR sessions per class
-- =============================================================================

alter table public.self_assessment_sessions
  add column if not exists class_id uuid references public.classes(id) on delete cascade,
  add column if not exists kind text not null default 'self_assessment';

alter table public.self_assessment_sessions drop constraint if exists self_assessment_sessions_kind_check;
alter table public.self_assessment_sessions
  add constraint self_assessment_sessions_kind_check check (kind in ('self_assessment', 'evidence_only'));

update public.self_assessment_sessions s
   set class_id = l.class_id
  from public.lessons l
 where l.id = s.lesson_id and s.class_id is null;

drop policy if exists "Teachers manage own self-assessment sessions" on public.self_assessment_sessions;
create policy "Teachers manage own self-assessment sessions" on public.self_assessment_sessions
  for all
  using (teacher_id = auth.uid())
  with check (
    teacher_id = auth.uid()
    and exists (select 1 from public.lessons l where l.id = lesson_id and l.teacher_id = auth.uid())
    and (class_id is null or exists (select 1 from public.classes c where c.id = class_id and c.teacher_id = auth.uid()))
  );

-- =============================================================================
-- 4. Functions
-- =============================================================================

-- Put a lesson into a class. The course is the class's course of the
-- lesson's subject; when the class has none, one is created.
create or replace function public.assign_lesson_to_class(p_lesson uuid, p_class uuid)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  t uuid := auth.uid();
  l record;
  cl record;
  v_course uuid;
  v_id uuid;
begin
  select * into l from lessons where id = p_lesson and teacher_id = t;
  if l is null then raise exception 'Lekce nenalezena.'; end if;
  select * into cl from classes where id = p_class and teacher_id = t;
  if cl is null then raise exception 'Třída nenalezena.'; end if;

  select lc.id into v_id from lesson_classes lc where lc.lesson_id = p_lesson and lc.class_id = p_class;
  if v_id is not null then return v_id; end if;

  if l.subject_id is not null then
    select co.id into v_course
      from courses co
     where co.teacher_id = t and co.class_id = p_class and co.subject_id = l.subject_id
     order by co.created_at
     limit 1;
    if v_course is null then
      insert into courses (teacher_id, class_id, subject_id, name)
      select t, p_class, l.subject_id, concat_ws(' ', s.name, cl.name)
        from subjects s where s.id = l.subject_id
      returning id into v_course;
    end if;
  end if;

  insert into lesson_classes (teacher_id, lesson_id, class_id, course_id, position)
  values (
    t, p_lesson, p_class, v_course,
    coalesce((select max(position) from lesson_classes where course_id = v_course), 0) + 1
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- Copy a lesson with its goal and criteria.
-- * p_class null: a plain copy in the library, in no class.
-- * p_class given: a separate copy for that class. The class's row moves to
--   the copy, and so does everything already recorded in that class: levels
--   of its pupils (onto the copy's criteria, by position), exit tickets,
--   proofs whose pupils are all in the class, and its QR sessions.
create or replace function public.copy_lesson(p_lesson uuid, p_class uuid default null)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  t uuid := auth.uid();
  l lessons;
  v_new uuid := gen_random_uuid();
  g educational_goals;
  v_goal uuid;
  c evaluation_criteria;
  crit_map jsonb := '{}'::jsonb;
  v_crit uuid;
begin
  select * into l from lessons where id = p_lesson and teacher_id = t;
  if l.id is null then raise exception 'Lekce nenalezena.'; end if;
  if p_class is not null and not exists (
    select 1 from lesson_classes where lesson_id = p_lesson and class_id = p_class
  ) then
    raise exception 'Lekce v této třídě není.';
  end if;

  -- The copy's home is the class it is for (or none for a library copy), so
  -- the insert trigger does not place it anywhere by itself.
  insert into lessons
  select (jsonb_populate_record(
    null::lessons,
    to_jsonb(l) || jsonb_build_object(
      'id', v_new,
      'title', case when p_class is null then l.title || ' (kopie)' else l.title end,
      'class_id', null,
      'course_id', null,
      'created_at', now(),
      'updated_at', now()
    )
  )).*;
  update lessons set class_id = case when p_class is null then null else p_class end,
                     course_id = (select course_id from lesson_classes where lesson_id = p_lesson and class_id = p_class)
   where id = v_new;

  for g in
    select eg.* from educational_goals eg join lesson_goals lg on lg.goal_id = eg.id where lg.lesson_id = p_lesson
  loop
    v_goal := gen_random_uuid();
    insert into educational_goals
    select (jsonb_populate_record(
      null::educational_goals,
      to_jsonb(g) || jsonb_build_object('id', v_goal, 'class_id', coalesce(p_class, g.class_id), 'created_at', now(), 'updated_at', now())
    )).*;
    insert into lesson_goals (lesson_id, goal_id) values (v_new, v_goal);
    for c in select * from evaluation_criteria where goal_id = g.id loop
      v_crit := gen_random_uuid();
      insert into evaluation_criteria
      select (jsonb_populate_record(
        null::evaluation_criteria,
        to_jsonb(c) || jsonb_build_object('id', v_crit, 'goal_id', v_goal, 'created_at', now())
      )).*;
      crit_map := crit_map || jsonb_build_object(c.id::text, v_crit);
    end loop;
  end loop;

  if p_class is not null then
    update lesson_classes set lesson_id = v_new where lesson_id = p_lesson and class_id = p_class;

    update criterion_assessments ca
       set criterion_id = (crit_map ->> ca.criterion_id::text)::uuid,
           lesson_id = case when ca.lesson_id = p_lesson then v_new else ca.lesson_id end
     where crit_map ? ca.criterion_id::text
       and exists (select 1 from class_students cs where cs.class_id = p_class and cs.student_id = ca.student_id);

    update exit_tickets et set lesson_id = v_new
     where et.lesson_id = p_lesson
       and exists (select 1 from class_students cs where cs.class_id = p_class and cs.student_id = et.student_id);

    update proofs_of_learning p set lesson_id = v_new
     where p.lesson_id = p_lesson
       and exists (select 1 from proof_students ps where ps.proof_id = p.id)
       and not exists (
         select 1 from proof_students ps
          where ps.proof_id = p.id
            and not exists (select 1 from class_students cs where cs.class_id = p_class and cs.student_id = ps.student_id)
       );

    update self_assessment_sessions set lesson_id = v_new where lesson_id = p_lesson and class_id = p_class;
  end if;

  return v_new;
end;
$$;

revoke all on function public.assign_lesson_to_class(uuid, uuid) from public, anon;
grant execute on function public.assign_lesson_to_class(uuid, uuid) to authenticated;
revoke all on function public.copy_lesson(uuid, uuid) from public, anon;
grant execute on function public.copy_lesson(uuid, uuid) to authenticated;

-- Search: a lesson's classes come from lesson_classes.
create or replace function public.search_everything(q text, p_teacher uuid default null, per_kind int default 5)
returns table (kind text, id uuid, title text, subtitle text, link_id uuid)
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  t uuid := coalesce(auth.uid(), p_teacher);
  pattern text;
begin
  if t is null or coalesce(trim(q), '') = '' then
    return;
  end if;
  pattern := '%' || lower(public.f_unaccent(trim(q))) || '%';

  return query
  (select 'lesson'::text, l.id, l.title,
          concat_ws(' · ',
            nullif(l.topic, ''),
            (select string_agg(cl.name, ', ' order by cl.name)
               from lesson_classes lc join classes cl on cl.id = lc.class_id
              where lc.lesson_id = l.id),
            l.month),
          null::uuid
     from lessons l
    where l.teacher_id = t
      and (
        lower(public.f_unaccent(l.title || ' ' || coalesce(l.topic, '') || ' ' || coalesce(l.description, '') || ' ' || coalesce(l.planned_activities, ''))) like pattern
        or exists (
          select 1
            from lesson_goals lg
            join educational_goals g on g.id = lg.goal_id
            left join evaluation_criteria ec on ec.goal_id = g.id
           where lg.lesson_id = l.id
             and lower(public.f_unaccent(
                   g.title || ' ' || coalesce(g.pupil_text, '') || ' ' ||
                   coalesce(ec.teacher_text, '') || ' ' || coalesce(ec.pupil_text, '') || ' ' || coalesce(ec.description, '')
                 )) like pattern
        )
      )
    order by (lower(public.f_unaccent(l.title)) like pattern) desc, l.title
    limit per_kind)
  union all
  (select 'plan'::text, c.id, c.name,
          concat_ws(' · ', s.name, cl.name),
          null::uuid
     from courses c
     left join subjects s on s.id = c.subject_id
     left join classes cl on cl.id = c.class_id
    where c.teacher_id = t
      and lower(public.f_unaccent(c.name)) like pattern
    order by c.name
    limit per_kind)
  union all
  (select 'student'::text, st.id, st.first_name || ' ' || st.last_name,
          st.nickname,
          null::uuid
     from students st
    where st.teacher_id = t
      and lower(public.f_unaccent(st.first_name || ' ' || st.last_name || ' ' || st.last_name || ' ' || st.first_name || ' ' || coalesce(st.nickname, ''))) like pattern
    order by st.last_name, st.first_name
    limit per_kind)
  union all
  (select 'class'::text, cl.id, cl.name,
          null::text,
          null::uuid
     from classes cl
    where cl.teacher_id = t
      and lower(public.f_unaccent(cl.name)) like pattern
    order by cl.name
    limit per_kind)
  union all
  (select 'proof'::text, p.id, p.title,
          concat_ws(' · ', to_char(p.date, 'DD. MM. YYYY'), left(coalesce(p.note, ''), 80)),
          (select ps.student_id from proof_students ps where ps.proof_id = p.id limit 1)
     from proofs_of_learning p
    where p.teacher_id = t
      and lower(public.f_unaccent(p.title || ' ' || coalesce(p.note, ''))) like pattern
    order by p.date desc
    limit per_kind)
  union all
  (select 'evaluation'::text, e.id, st.first_name || ' ' || st.last_name,
          concat_ws(' · ', eg.name, e.period),
          e.group_id
     from evaluations e
     join students st on st.id = e.student_id
     left join evaluation_groups eg on eg.id = e.group_id
    where e.teacher_id = t
      and e.group_id is not null
      and lower(public.f_unaccent(coalesce(e.text, '') || ' ' || st.first_name || ' ' || st.last_name)) like pattern
    order by e.created_at desc
    limit per_kind);
end;
$$;

revoke all on function public.search_everything(text, uuid, int) from public, anon;
grant execute on function public.search_everything(text, uuid, int) to authenticated, service_role;

-- =============================================================================
-- 5. The old three-step goal levels
-- =============================================================================

drop trigger if exists mirror_goal_level_to_criteria on public.student_goal_levels;
drop function if exists public.mirror_goal_level_to_criteria();
drop table if exists public.student_goal_levels;
drop function if exists public.legacy_level_to_jctu(text, text[]);
drop function if exists public.goal_level_names(uuid);
