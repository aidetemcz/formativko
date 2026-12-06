-- v3 phase 8: the "Ke schválení" queue (zadání v3 kap. 5.10).
--
-- Everything AI has read or a pupil has sent waits here until the teacher
-- approves it; only then does the app store a proof or a level.
--
-- pending_items:
-- * kind      propustka | kniha (a page of the progress book) | sken (pages of
--             a pupil's work) | hlas | foto (phase 9)
-- * source    where it came from: self_paper, scan, voice, pupil_upload, email
-- * payload   the proposal: levels per criterion, comments, the book page's
--             entries, the scan's pages and title … (shape per kind, see
--             src/lib/pending.ts)
-- * file_path the photo / page in proof-files (<teacher id>/…)
-- * student_id, lesson_id, class_id  who and what the proposal is about
-- * sheet_code    the QR code it was read by (print_sheets.code), if any
-- * needs_review  no QR: the pupil was matched by name and needs a careful look
-- * status    pending | approved | discarded
--
-- Safe to run more than once.

create table if not exists public.pending_items (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('propustka', 'kniha', 'sken', 'hlas', 'foto')),
  source text not null default 'self_paper',
  payload jsonb not null default '{}'::jsonb,
  file_path text,
  student_id uuid references public.students(id) on delete set null,
  lesson_id uuid references public.lessons(id) on delete cascade,
  class_id uuid references public.classes(id) on delete set null,
  sheet_code text,
  needs_review boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'approved', 'discarded')),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists pending_items_queue_idx
  on public.pending_items (teacher_id, status, created_at desc);

alter table public.pending_items enable row level security;

drop policy if exists "Teachers manage own pending items" on public.pending_items;
create policy "Teachers manage own pending items" on public.pending_items
  for all
  using (teacher_id = auth.uid())
  with check (
    teacher_id = auth.uid()
    and (student_id is null or exists (select 1 from public.students s where s.id = student_id and s.teacher_id = auth.uid()))
    and (lesson_id is null or exists (select 1 from public.lessons l where l.id = lesson_id and l.teacher_id = auth.uid()))
  );

drop trigger if exists update_pending_items_updated_at on public.pending_items;
create trigger update_pending_items_updated_at
  before update on public.pending_items
  for each row execute function public.update_updated_at_column();
