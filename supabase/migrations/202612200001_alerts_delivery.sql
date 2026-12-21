-- Additive. Routes authenticate using the user's JWT before calling service-only storage.
create table if not exists public.auryn_notify_settings (
 user_id uuid primary key references auth.users(id) on delete cascade,
 settings jsonb not null default '{}'::jsonb,
 mailbox text, last_scan timestamptz, changed timestamptz not null default now()
);
create index if not exists auryn_notify_due on public.auryn_notify_settings(last_scan nulls first)
 where settings->>'automatic'='true';
create table if not exists public.auryn_notify_devices (
 user_id uuid not null references auth.users(id) on delete cascade,
 id uuid not null, platform text not null check (platform in ('ios','web')),
 fingerprint text not null unique, target jsonb not null, changed timestamptz not null default now(),
 primary key(user_id,id)
);
create table if not exists public.auryn_notify_queue (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 event_id uuid references public.auryn_alert_events(id) on delete cascade,
 device_id uuid, channel text not null check(channel in ('ios','web','email')),
 story_key text, title text not null, detail text not null, created timestamptz not null default now(),
 available timestamptz not null default now(), attempts smallint not null default 0,
 lease uuid, status text not null default 'waiting',
 check((channel='email')=(device_id is null)),
 foreign key(user_id,device_id) references public.auryn_notify_devices(user_id,id) on delete cascade
);
create unique index if not exists auryn_notify_unique_event on public.auryn_notify_queue
 (event_id,channel,coalesce(device_id,'00000000-0000-0000-0000-000000000000'::uuid)) where event_id is not null;
-- A single headline can match several filters. Preserve its rule history but deliver just one copy.
create unique index if not exists auryn_notify_unique_story on public.auryn_notify_queue
 (user_id,story_key,channel,coalesce(device_id,'00000000-0000-0000-0000-000000000000'::uuid)) where story_key is not null;
create index if not exists auryn_notify_pending on public.auryn_notify_queue(available) where status='waiting';
create index if not exists auryn_notify_person on public.auryn_notify_queue(user_id,device_id);
create index if not exists auryn_notify_retention on public.auryn_notify_queue(created);
create table if not exists public.auryn_mail_meter (
 day date primary key, used integer not null check(used between 0 and 100)
);
create table if not exists public.auryn_notify_ticks (
 ticket uuid primary key, expires timestamptz not null
);
do $$
declare t text;
begin
 foreach t in array array['auryn_notify_settings','auryn_notify_devices','auryn_notify_queue','auryn_mail_meter','auryn_notify_ticks'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public, anon, authenticated',t);
  execute format('grant select,insert,update,delete on public.%I to service_role',t);
 end loop;
end $$;

-- Concurrent support, retry, test and alert emails all consume the same conservative budget.
create or replace function public.auryn_reserve_mail() returns boolean
language plpgsql set search_path='' as $$
declare d date := (clock_timestamp() at time zone 'UTC')::date;
begin
 perform pg_advisory_xact_lock(640031961);
 if (select coalesce(sum(used),0) from public.auryn_mail_meter where day >= date_trunc('month',d::timestamp)::date and day <= d) >= 3000
 then return false; end if;
 insert into public.auryn_mail_meter as m(day,used) values (d,1)
 on conflict(day) do update set used=m.used+1 where m.used<100;
 return found;
end $$;

-- Replacing an installation drops deliveries associated with its previous owner or token.
create or replace function public.auryn_attach_device(p_user uuid,p_id uuid,p_platform text,p_fingerprint text,p_target jsonb)
returns boolean language plpgsql set search_path='' as $$
begin
 perform pg_advisory_xact_lock(640031962);
 if exists(select 1 from public.auryn_notify_devices where user_id=p_user and id=p_id and fingerprint=p_fingerprint and target=p_target)
 then return true; end if;
 if (select count(*) from public.auryn_notify_devices where user_id=p_user and id<>p_id and fingerprint<>p_fingerprint)>=6
 then return false; end if;
 delete from public.auryn_notify_devices where fingerprint=p_fingerprint or (user_id=p_user and id=p_id);
 insert into public.auryn_notify_devices(user_id,id,platform,fingerprint,target) values(p_user,p_id,p_platform,p_fingerprint,p_target);
 return true;
end $$;

-- Only server-authorized, newly inserted observations can fan out. Account history is never replayed.
create or replace function public.auryn_queue_observation() returns trigger language plpgsql set search_path='' as $$
begin
 if current_user <> 'service_role' then return new; end if;
 insert into public.auryn_notify_queue(user_id,event_id,device_id,channel,title,detail,story_key)
 select new.user_id,new.id,d.id,d.platform,left(new.title,150),left(new.detail,800),case when new.event_key like 'news:%' then new.event_key end
 from public.auryn_notify_devices d where d.user_id=new.user_id
 union all
 select new.user_id,new.id,null::uuid,'email',left(new.title,150),left(new.detail,1500),case when new.event_key like 'news:%' then new.event_key end
 from public.auryn_notify_settings s where s.user_id=new.user_id and s.settings->>'email'='true' and s.mailbox is not null
 on conflict do nothing;
 return new;
end $$;
drop trigger if exists auryn_queue_observation on public.auryn_alert_events;
create trigger auryn_queue_observation after insert on public.auryn_alert_events
for each row execute function public.auryn_queue_observation();

-- Claim a small number of records. An interrupted tick may resume after its lease expires.
create or replace function public.auryn_claim_alerts(p_limit int)
returns setof public.auryn_notify_queue language sql set search_path='' as $$
 with selected as (
 select id from public.auryn_notify_queue
 where status='waiting' and available<=now() and created>now()-interval '24 hours' and attempts<4
 order by available,created limit greatest(1,least(p_limit,12)) for update skip locked
 )
 update public.auryn_notify_queue as j set available=now()+interval '90 seconds',lease=gen_random_uuid(),attempts=j.attempts+1
 from selected where selected.id=j.id returning j.*
$$;

create or replace function public.auryn_scan_accounts()
returns table(user_id uuid,settings jsonb) language sql set search_path='' as $$
 with selected as (
 select s.user_id from public.auryn_notify_settings s
 where s.settings->>'automatic'='true' and (s.last_scan is null or s.last_scan < now()-interval '4 minutes')
 order by s.last_scan nulls first,s.user_id limit 1 for update skip locked
 )
 update public.auryn_notify_settings as p set last_scan=now()
 from selected where selected.user_id=p.user_id returning p.user_id,p.settings
$$;

-- Tickets are valid once, for two minutes. There is no permanent secret in a cron URL.
create or replace function public.auryn_consume_tick(p_ticket uuid) returns boolean language plpgsql set search_path='' as $$
begin
 delete from public.auryn_notify_ticks where ticket=p_ticket and expires>now();
 return found;
end $$;
revoke all on function public.auryn_reserve_mail(), public.auryn_attach_device(uuid,uuid,text,text,jsonb), public.auryn_queue_observation(), public.auryn_claim_alerts(int), public.auryn_scan_accounts(), public.auryn_consume_tick(uuid) from public,anon,authenticated;
grant execute on function public.auryn_reserve_mail(), public.auryn_attach_device(uuid,uuid,text,text,jsonb), public.auryn_queue_observation(), public.auryn_claim_alerts(int), public.auryn_scan_accounts(), public.auryn_consume_tick(uuid) to service_role;
