-- Archiving a class (teacher's decision 16. 12. 2026): an archived class
-- leaves the class list and the pickers, but keeps its pupils, lessons,
-- levels and proofs; it can be brought back on its page.
alter table public.classes add column if not exists archived_at timestamptz;
