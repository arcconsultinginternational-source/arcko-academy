-- Branch-specific Meta observations; ad IDs stay strings through JSON.
create table public.marketing_ads (
 branch_id bigint not null references public.branches(id),
 ad text not null check(ad ~ '^[1-9][0-9]{0,29}$'),
 start_day date not null, end_day date not null check(end_day>=start_day),
 label text not null check(length(label) between 1 and 300),
 campaign text not null check(length(campaign)<=300),
 spend bigint not null check(spend between 0 and 100000000000),
 impressions bigint check(impressions>=0), clicks bigint check(clicks>=0),
 enquiries bigint check(enquiries>=0),
 primary key(branch_id,ad,start_day,end_day),
 exclude using gist (int8range(branch_id,branch_id,'[]') with &&, numrange(ad::numeric,ad::numeric,'[]') with &&, daterange(start_day,end_day,'[]') with &&)
);
create table public.marketing_matches (
 branch_id bigint not null references public.branches(id),
 record_key text not null check(record_key ~ '^[ls][0-9]{1,18}$'),
 ad text not null check(ad ~ '^[1-9][0-9]{0,29}$'),
 contact_day date not null,
 primary key(branch_id,record_key)
);
alter table public.marketing_ads enable row level security;
alter table public.marketing_matches enable row level security;
revoke all on public.marketing_ads, public.marketing_matches from public,anon,authenticated;
grant select,insert,update on public.marketing_ads to authenticated;
grant select,insert,update,delete on public.marketing_matches to authenticated;
create policy marketing_finance on public.marketing_ads for all to authenticated
using ((select public.my_role())='owner' or ((select public.my_role())='manager' and branch_id=(select public.my_branch())))
with check ((select public.my_role())='owner' or ((select public.my_role())='manager' and branch_id=(select public.my_branch())));
create policy marketing_match_finance on public.marketing_matches for all to authenticated
using ((select public.my_role())='owner' or ((select public.my_role())='manager' and branch_id=(select public.my_branch())))
with check (((select public.my_role())='owner' or ((select public.my_role())='manager' and branch_id=(select public.my_branch()))) and exists(select 1 from public.marketing_ads a where a.branch_id=marketing_matches.branch_id and a.ad=marketing_matches.ad and marketing_matches.contact_day between a.start_day and a.end_day));
notify pgrst,'reload schema';