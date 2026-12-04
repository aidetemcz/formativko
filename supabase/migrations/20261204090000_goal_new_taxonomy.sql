-- v3 phase 1: the lesson goal by the New Taxonomy (Marzano & Kendall),
-- zadání v3 kap. 5.1. The goal lives in educational_goals (one per lesson,
-- linked through lesson_goals); these columns hold what assistant 01 returns
-- next to the goal itself:
--
-- * mk_level      1–6 (vybavování … já-systém)
-- * mk_process    the process of the level, as the Key's YAML names it
--                 (e.g. vybaveni, integrace, porovnavani …)
-- * mk_dimension  deklarativni-znalosti | myslenkove-postupy |
--                 psychomotoricke-dovednosti
-- * learning_contexts  two learning contexts (jsonb array of strings)
-- * success_criterion  one sentence: how the teacher knows the goal is met
-- * competences   key competences and cross-curricular themes the goal
--                 develops: [{code, name, evidence}]
--
-- All optional: goals written before v3 keep working. Safe to run more than once.

alter table public.educational_goals
  add column if not exists mk_level int,
  add column if not exists mk_process text,
  add column if not exists mk_dimension text,
  add column if not exists learning_contexts jsonb not null default '[]'::jsonb,
  add column if not exists success_criterion text not null default '',
  add column if not exists competences jsonb not null default '[]'::jsonb;

alter table public.educational_goals drop constraint if exists educational_goals_mk_level_check;
alter table public.educational_goals
  add constraint educational_goals_mk_level_check check (mk_level is null or mk_level between 1 and 6);

alter table public.educational_goals drop constraint if exists educational_goals_mk_dimension_check;
alter table public.educational_goals
  add constraint educational_goals_mk_dimension_check check (
    mk_dimension is null
    or mk_dimension in ('deklarativni-znalosti', 'myslenkove-postupy', 'psychomotoricke-dovednosti')
  );

-- Assistant 04 marks missing facts „[doplnit: …]“ and lists them under
-- „K ověření“; the list is kept with the draft.
alter table public.evaluations
  add column if not exists to_verify jsonb not null default '[]'::jsonb;
