-- Several files on a thematic plan (teacher's decision 16. 12. 2026, at most
-- five, enforced in the app): [{ name, path }] in course-files. The first one
-- stays in thematic_plan_file_name/_url too.
alter table public.courses add column if not exists plan_files jsonb not null default '[]'::jsonb;

update public.courses
   set plan_files = jsonb_build_array(jsonb_build_object('name', coalesce(thematic_plan_file_name, 'Soubor'), 'path', thematic_plan_file_url))
 where thematic_plan_file_url is not null
   and plan_files = '[]'::jsonb;
