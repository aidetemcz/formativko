-- Potřeby ve výuce (teacher's decision 11. 12. 2026): the profile holds the
-- single choice (task_approach: nizka_sebeduvera = "Potřebuje větší podporu",
-- bezna_podpora = "Standardní podpora", zvidavost = "Vítá náročnější zadání")
-- and the teacher's own words on what helps the pupil in lessons, checked for
-- diagnoses before saving (api/check-needs). Groups of the Katalog PO, the
-- level of support and "gifted" stay as columns but are no longer used.
alter table public.students add column if not exists needs_text text;

-- "Nadaný žák" became "Vítá náročnější zadání".
update public.students
   set task_approach = 'zvidavost'
 where gifted = true
   and (task_approach is null or task_approach = 'bezna_podpora');
