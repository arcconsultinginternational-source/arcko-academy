begin;
-- Existing invitations stay intact. Only verified parents can opt in through the API.
create table if not exists public.club_preferences(
 link uuid primary key references public.family_links(id) on delete cascade,
 recipient text not null, offers boolean not null default false,
 started timestamptz not null default now()
);
create table if not exists public.club_settings(
 branch_id bigint primary key references public.branches(id) on delete cascade,
 photos boolean not null default false, reminder boolean not null default false,
 credits boolean not null default false, custom boolean not null default false
);
create table if not exists public.club_log(
 event text primary key, created timestamptz not null default now(),
 accepted boolean not null default false
);
create table if not exists public.club_worker(id int primary key check(id=1),secret uuid not null default gen_random_uuid());
insert into public.club_worker(id) values(1) on conflict do nothing;
alter table public.club_preferences enable row level security;
alter table public.club_settings enable row level security;
alter table public.club_log enable row level security;
alter table public.club_worker enable row level security;
revoke all on public.club_preferences,public.club_settings,public.club_log,public.club_worker from public,anon,authenticated;
grant all on public.club_preferences,public.club_settings,public.club_log,public.club_worker to service_role;

alter table public.family_images add column if not exists published_at timestamptz;
alter table public.family_images alter column published_at set default now();
alter table public.students add column if not exists two_left_at timestamptz;
create or replace function public.club_credit_change() returns trigger language plpgsql as $$
begin
 if new.total-new.sessions_used=2 and old.total-old.sessions_used>2 and new.sessions_used>old.sessions_used then
   new.two_left_at=now();
 elsif new.total-new.sessions_used<>2 then
   new.two_left_at=null;
 end if;
 return new;
end $$;
create or replace trigger club_credit_trigger before update of total,sessions_used on public.students
for each row execute function public.club_credit_change();

create or replace view public.club_due with (security_invoker=true) as
with members as (
 select f.id as link,s.id as sid,s.branch_id,s.total,s.sessions_used,s.two_left_at,p.started,
 c.photos,c.reminder,c.credits
 from public.club_preferences p join public.family_links f on f.id=p.link
 join public.students s on s.id=f.student_id join public.club_settings c on c.branch_id=s.branch_id
 where s.status='Active' and f.line_id is not null
), events as (
 select m.link, 'photos' as kind, i.lesson_id::text as ref, max(i.published_at) as moment
 from members m join public.attendance a on a.student_id=m.sid and a.status='Present'
 join public.family_images i on i.lesson_id=a.lesson_id and m.sid=any(i.audience)
 where m.photos and i.expires>now()+interval '5 minutes' and i.published_at>=m.started
 group by m.link,i.lesson_id having max(i.published_at)<now()-interval '2 minutes'
 union all
 select m.link,'reminder',l.id::text, (l.date+l.time::time) at time zone 'Asia/Bangkok'
 from members m join public.lesson_students ls on ls.student_id=m.sid
 join public.lessons l on l.id=ls.lesson_id and l.branch_id=m.branch_id
 where m.reminder and (l.date+l.time::time) at time zone 'Asia/Bangkok' > now()+interval '23 hours 30 minutes'
 and (l.date+l.time::time) at time zone 'Asia/Bangkok' <= now()+interval '24 hours'
 and not exists(select from public.attendance a where a.lesson_id=l.id and a.student_id=m.sid)
 union all
 select link,'credits',extract(epoch from two_left_at)::text,two_left_at from members
 where credits and total-sessions_used=2 and two_left_at>=started and two_left_at>now()-interval '12 hours'
)
select e.*,e.link::text||':'||kind||':'||ref as event from events e
where not exists(select from public.club_log g where g.event=e.link::text||':'||kind||':'||ref
 and (g.accepted or g.created<now()-interval '20 hours'));
revoke all on public.club_due from public,anon,authenticated;
grant select on public.club_due to service_role;
select cron.schedule('arcko-club-alerts','*/5 * * * *',$job$
 delete from public.club_log where created<now()-interval '90 days';
 select net.http_post(url:='https://arcko-academy.vercel.app/api/family',
 headers:=jsonb_build_object('Content-Type','application/json','x-club-worker',secret::text),
 body:='{"action":"clubWorker"}'::jsonb,timeout_milliseconds:=45000)
 from public.club_worker where exists(select from public.club_due);
$job$);
commit;
