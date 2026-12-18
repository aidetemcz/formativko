-- The class's grade (teacher's decision 18. 12. 2026): ZŠ 1–9, multi-year
-- gymnázium prima–oktáva, SŠ 1–4. Tiny reads it for the RVP stage and the
-- pupils' age; the name stays free text.
alter table public.classes add column if not exists grade text;
alter table public.classes drop constraint if exists classes_grade_check;
alter table public.classes add constraint classes_grade_check
  check (grade is null or grade ~ '^(zs-[1-9]|gym-[1-8]|ss-[1-4])$');
