begin;
create extension if not exists pg_cron;
create table if not exists public.family_links(
 id uuid primary key default gen_random_uuid(),student_id bigint references public.students(id) on delete cascade not null,
 code_hash text unique, valid_until timestamptz, line_id text, unique(student_id,line_id));
create table if not exists public.family_images(
 id uuid primary key default gen_random_uuid(),lesson_id bigint not null references public.lessons(id) on delete cascade,
 audience bigint[] not null, expires timestamptz not null, image text not null check(length(image)<=1500000));
alter table public.family_links enable row level security;
alter table public.family_images enable row level security;
revoke all on public.family_links,public.family_images from public,anon,authenticated;
grant all on public.family_links,public.family_images to service_role;
create index if not exists family_expiry on public.family_images(expires);
select cron.schedule('arcko-gallery-clean','* * * * *',$job$delete from public.family_images where expires<=now()+interval '1 minute';$job$);
notify pgrst,'reload schema';
commit;
