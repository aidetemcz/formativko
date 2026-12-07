-- The teacher's own note on a pupil for one lesson (lesson page, "Přiřadit
-- třídě"). It sits beside the pupil's profile and goes to the individualization
-- assistant with names swapped for nicknames. A row may hold only the note
-- (no draft yet, approved_at null), so pupils never see it.
--
-- Safe to run more than once.

alter table public.lesson_individualizations
  add column if not exists teacher_note text not null default '';
