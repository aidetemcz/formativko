-- v3 phase 4: the lesson generator, the concept map and the course of the
-- lesson (zadání v3 kap. 5.4–5.6).
--
-- lessons:
-- * concept_ids  concepts of the concept map (Matematika, Informatika) the
--                lesson works with, as the map's ids
-- * week         week(s) from the thematic plan ("4", "4–5")
-- * textbook     textbook or workbook from the plan's notes
-- * svp_outcome  "Ukončení učiva dle ŠVP" / the outcome from the school's ŠVP
-- * island_text  the pupils' goal for the progress-map island (phase 7);
--                empty means the pupil goal is used
-- The course of the lesson (prompt 06) goes into materials.lesson_flow.
--
-- educational_goals.class_id becomes optional (see the end).
-- Safe to run more than once.

alter table public.lessons
  add column if not exists concept_ids text[] not null default '{}',
  add column if not exists week text,
  add column if not exists textbook text not null default '',
  add column if not exists svp_outcome text not null default '',
  add column if not exists island_text text not null default '';

create index if not exists lessons_concept_ids_idx on public.lessons using gin (concept_ids);

-- A lesson from the generator can live in the library before it has a class,
-- and its goal with it (the goal's class was only ever the lesson's home).
alter table public.educational_goals alter column class_id drop not null;
