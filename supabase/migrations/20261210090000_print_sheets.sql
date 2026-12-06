-- v3 phase 7: printed sheets carry a QR code instead of the pupil's name
-- (zadání v3 kap. 5.9).
--
-- print_sheets: one row per printed sheet a pupil fills in.
-- * code        short random code in the sheet's QR (the QR holds
--               <app>/q/<code>); it says nothing about the pupil by itself
-- * kind        propustka | kniha (a page of the progress book)
-- * student_id, class_id
-- * lesson_ids  the lessons on the sheet (one for a propustka, one or two for
--               a book page)
-- Printing the same sheet again reuses its code (unique key below), so an
-- older printout still reads correctly.
--
-- exit_tickets.sheet_code: the code of the sheet a paper ticket was read
-- from (filled when reading papers in phase 8).
--
-- Safe to run more than once.

create table if not exists public.print_sheets (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12),
  kind text not null check (kind in ('propustka', 'kniha')),
  student_id uuid not null references public.students(id) on delete cascade,
  class_id uuid references public.classes(id) on delete set null,
  lesson_ids uuid[] not null check (cardinality(lesson_ids) between 1 and 4),
  created_at timestamptz not null default now()
);

create unique index if not exists print_sheets_identity_idx
  on public.print_sheets (teacher_id, kind, student_id, class_id, lesson_ids) nulls not distinct;

alter table public.print_sheets enable row level security;

drop policy if exists "Teachers manage own print sheets" on public.print_sheets;
create policy "Teachers manage own print sheets" on public.print_sheets
  for all
  using (teacher_id = auth.uid())
  with check (
    teacher_id = auth.uid()
    and exists (select 1 from public.students s where s.id = student_id and s.teacher_id = auth.uid())
  );

alter table public.exit_tickets add column if not exists sheet_code text;
