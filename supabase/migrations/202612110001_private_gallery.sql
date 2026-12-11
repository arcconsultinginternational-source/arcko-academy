begin;
create extension if not exists pg_net;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('arcko-family','arcko-family',false,1200000,array['image/jpeg'])
on conflict(id) do update set public=false,file_size_limit=1200000,allowed_mime_types=array['image/jpeg'];
drop policy if exists arcko_private on storage.objects;
create policy arcko_private on storage.objects as restrictive for all to anon,authenticated
using(bucket_id <> 'arcko-family') with check(bucket_id <> 'arcko-family');
alter table public.family_images alter column image drop not null;
alter table public.family_images add column if not exists object_name text;
create table if not exists public.gallery_gc(name text primary key, due timestamptz not null);
create table if not exists public.gallery_worker(id int primary key check(id=1), secret uuid default gen_random_uuid() not null);
alter table public.gallery_gc enable row level security;
alter table public.gallery_worker enable row level security;
revoke all on public.gallery_gc,public.gallery_worker from public,anon,authenticated;
grant all on public.gallery_gc,public.gallery_worker to service_role;
insert into public.gallery_worker(id) values(1) on conflict do nothing;
create or replace function public.gallery_deleted() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.object_name is not null then
 insert into public.gallery_gc values(old.object_name,now()) on conflict(name) do update set due=now();
 end if;
 return old;
end $$;
create or replace trigger family_deleted after delete on public.family_images for each row execute function public.gallery_deleted();
select cron.schedule('arcko-gallery-clean','* * * * *',$job$
 delete from public.family_images where expires<=now();
 select net.http_post(url:='https://arcko-academy.vercel.app/api/family',
 headers:=jsonb_build_object('Content-Type','application/json','X-Gallery-Worker',secret::text),
 body:='{"action":"cleanup"}'::jsonb,timeout_milliseconds:=30000)
 from public.gallery_worker where exists(select from public.gallery_gc where due<=now())
 or exists(select from public.family_images where image is not null);
$job$);
notify pgrst,'reload schema';
commit;
