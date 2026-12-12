begin;
create table if not exists public.workshop_receipts(
lesson_id bigint not null, student_id bigint not null, request_id uuid unique not null,
primary key(lesson_id,student_id));
alter table public.workshop_receipts enable row level security;
revoke all on public.workshop_receipts from public,anon,authenticated;
create or replace function public.pay_workshop(p_request uuid,p_lesson bigint,p_student bigint,p_amount numeric,p_method text,p_date date,p_confirmed boolean)
returns text language plpgsql security definer set search_path='' as $$
declare a public.profiles%rowtype;l public.lessons%rowtype;s public.students%rowtype;inv text;
begin
select * into a from public.profiles where id=auth.uid();
if a.role is null or a.role not in ('owner','admin','manager') then raise exception 'Staff permission required';end if;
select * into l from public.lessons where id=p_lesson for update;
if not found or l.class_group_id is not null or coalesce(l.title,'') not like 'Workshop · %' or l.branch_id is null then raise exception 'Choose a one-time workshop';end if;
if a.role<>'owner' and a.branch_id is distinct from l.branch_id then raise exception 'Wrong branch';end if;
select * into s from public.students where id=p_student for update;
if not found or s.branch_id is distinct from l.branch_id or s.status is distinct from 'Active' then raise exception 'Choose an active student in this branch';end if;
if exists(select 1 from public.workshop_receipts where lesson_id=l.id and student_id=s.id) then raise exception 'Already paid. Check the roster and invoice before continuing.';end if;
if p_confirmed is not true or p_amount is null or p_amount<=0 or p_amount::text in ('NaN','Infinity','-Infinity') or round(p_amount,2)<>p_amount or p_method is null or p_method not in ('Cash','PromptPay','Bank transfer','Card') or p_date is null or p_date>timezone('Asia/Bangkok',now())::date then raise exception 'Check payment details';end if;
if exists(select 1 from public.attendance where lesson_id=l.id and student_id=s.id) then raise exception 'Attendance already recorded. Review before billing.';end if;
if not exists(select 1 from public.lesson_students where lesson_id=l.id and student_id=s.id) then
if (select count(*) from public.lesson_students where lesson_id=l.id)+jsonb_array_length(coalesce(l.trial_guests,'[]'::jsonb))>=8 then raise exception 'Workshop full';end if;
if exists(select 1 from public.lesson_students r join public.lessons x on x.id=r.lesson_id where r.student_id=s.id and x.date=l.date and x.time::time<coalesce(l.end_time,l.time::time+interval '90 minutes') and l.time::time<coalesce(x.end_time,x.time::time+interval '90 minutes')) then raise exception 'Student has an overlapping lesson';end if;
insert into public.lesson_students(branch_id,lesson_id,student_id) values(l.branch_id,l.id,s.id);
end if;
insert into public.invoices(branch_id,student_id,subject,amount,status,date,due,method)
values(l.branch_id,s.id,l.subject,p_amount,'Paid',p_date,p_date,p_method) returning id into inv;
insert into public.paid_enrolment_requests(request_id,actor_id,student_id,invoice_id) values(p_request,a.id,s.id,inv);
insert into public.workshop_receipts values(l.id,s.id,p_request);
update public.students set total=coalesce(total,0)+1 where id=s.id;
return inv;
end $$;
revoke all on function public.pay_workshop(uuid,bigint,bigint,numeric,text,date,boolean) from public,anon;
grant execute on function public.pay_workshop(uuid,bigint,bigint,numeric,text,date,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
