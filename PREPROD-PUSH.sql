-- R51. Opt-in preprod only. Requires the existing pg_net and pg_cron extensions.
begin;
create table if not exists public.auryn_stage_documents (
 user_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('note','comparison','view','alert')),
 key text not null check(length(key) between 1 and 80),
 body jsonb not null check(jsonb_typeof(body)='object' and octet_length(body::text)<=20000),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),primary key(user_id,kind,key)
);
alter table public.auryn_stage_documents enable row level security;
drop policy if exists auryn_stage_documents_own on public.auryn_stage_documents;
create policy auryn_stage_documents_own on public.auryn_stage_documents for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select,insert,update,delete on public.auryn_stage_documents to authenticated;
create table if not exists public.auryn_stage_alert_events (
 id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,
 rule_key text not null,event_key text not null,symbol text not null,title text not null,detail text not null,
 snapshot_id text not null,created_at timestamptz not null default now(),read_at timestamptz,
 unique(user_id,rule_key,event_key)
);
alter table public.auryn_stage_alert_events enable row level security;
drop policy if exists auryn_stage_alert_events_own on public.auryn_stage_alert_events;
create policy auryn_stage_alert_events_own on public.auryn_stage_alert_events for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select,insert,update,delete on public.auryn_stage_alert_events to authenticated;
create index if not exists auryn_stage_alert_events_recent on public.auryn_stage_alert_events(user_id,created_at desc);

grant all on public.auryn_stage_documents,public.auryn_stage_alert_events to service_role;
revoke insert,delete,update on public.auryn_stage_alert_events from authenticated,anon,public;
grant update(read_at) on public.auryn_stage_alert_events to authenticated;
-- Additive. Routes authenticate using the user's JWT before calling service-only storage.
create table if not exists public.auryn_stage_notify_settings (
 user_id uuid primary key references auth.users(id) on delete cascade,
 settings jsonb not null default '{}'::jsonb,
 mailbox text, last_scan timestamptz, changed timestamptz not null default now()
);
create index if not exists auryn_stage_notify_due on public.auryn_stage_notify_settings(last_scan nulls first)
 where settings->>'automatic'='true';
create table if not exists public.auryn_stage_notify_devices (
 user_id uuid not null references auth.users(id) on delete cascade,
 id uuid not null, platform text not null check (platform in ('ios','web')),
 fingerprint text not null unique, target jsonb not null, changed timestamptz not null default now(),
 primary key(user_id,id)
);
create table if not exists public.auryn_stage_notify_queue (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 event_id uuid references public.auryn_stage_alert_events(id) on delete cascade,
 device_id uuid, channel text not null check(channel in ('ios','web','email')),
 story_key text, title text not null, detail text not null, created timestamptz not null default now(),
 available timestamptz not null default now(), attempts smallint not null default 0,
 lease uuid, status text not null default 'waiting',
 check((channel='email')=(device_id is null)),
 foreign key(user_id,device_id) references public.auryn_stage_notify_devices(user_id,id) on delete cascade
);
create unique index if not exists auryn_stage_notify_unique_event on public.auryn_stage_notify_queue
 (event_id,channel,coalesce(device_id,'00000000-0000-0000-0000-000000000000'::uuid)) where event_id is not null;
-- A single headline can match several filters. Preserve its rule history but deliver just one copy.
create unique index if not exists auryn_stage_notify_unique_story on public.auryn_stage_notify_queue
 (user_id,story_key,channel,coalesce(device_id,'00000000-0000-0000-0000-000000000000'::uuid)) where story_key is not null;
create index if not exists auryn_stage_notify_pending on public.auryn_stage_notify_queue(available) where status='waiting';
create index if not exists auryn_stage_notify_person on public.auryn_stage_notify_queue(user_id,device_id);
create index if not exists auryn_stage_notify_retention on public.auryn_stage_notify_queue(created);
create table if not exists public.auryn_stage_mail_meter (
 day date primary key, used integer not null check(used between 0 and 100)
);
create table if not exists public.auryn_stage_notify_ticks (
 ticket uuid primary key, expires timestamptz not null
);
do $$
declare t text;
begin
 foreach t in array array['auryn_stage_notify_settings','auryn_stage_notify_devices','auryn_stage_notify_queue','auryn_stage_mail_meter','auryn_stage_notify_ticks'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public, anon, authenticated',t);
  execute format('grant select,insert,update,delete on public.%I to service_role',t);
 end loop;
end $$;

-- Concurrent support, retry, test and alert emails all consume the same conservative budget.
create or replace function public.auryn_stage_reserve_mail() returns boolean
language plpgsql set search_path='' as $$
declare d date := (clock_timestamp() at time zone 'UTC')::date;
begin
 perform pg_advisory_xact_lock(640031961);
 if (select coalesce(sum(used),0) from public.auryn_stage_mail_meter where day >= date_trunc('month',d::timestamp)::date and day <= d) >= 3000
 then return false; end if;
 insert into public.auryn_stage_mail_meter as m(day,used) values (d,1)
 on conflict(day) do update set used=m.used+1 where m.used<100;
 return found;
end $$;

-- Replacing an installation drops deliveries associated with its previous owner or token.
create or replace function public.auryn_stage_attach_device(p_user uuid,p_id uuid,p_platform text,p_fingerprint text,p_target jsonb)
returns boolean language plpgsql set search_path='' as $$
begin
 perform pg_advisory_xact_lock(640031963);
 if exists(select 1 from public.auryn_stage_notify_devices where user_id=p_user and id=p_id and fingerprint=p_fingerprint and target=p_target)
 then return true; end if;
 if (select count(*) from public.auryn_stage_notify_devices where user_id=p_user and id<>p_id and fingerprint<>p_fingerprint)>=6
 then return false; end if;
 delete from public.auryn_stage_notify_devices where fingerprint=p_fingerprint or (user_id=p_user and id=p_id);
 insert into public.auryn_stage_notify_devices(user_id,id,platform,fingerprint,target) values(p_user,p_id,p_platform,p_fingerprint,p_target);
 return true;
end $$;

-- Only server-authorized, newly inserted observations can fan out. Account history is never replayed.
create or replace function public.auryn_stage_queue_observation() returns trigger language plpgsql set search_path='' as $$
begin
 if current_user <> 'service_role' then return new; end if;
 insert into public.auryn_stage_notify_queue(user_id,event_id,device_id,channel,title,detail,story_key)
 select new.user_id,new.id,d.id,d.platform,left(new.title,150),left(new.detail,800),case when new.event_key like 'news:%' then new.event_key end
 from public.auryn_stage_notify_devices d where d.user_id=new.user_id
 union all
 select new.user_id,new.id,null::uuid,'email',left(new.title,150),left(new.detail,1500),case when new.event_key like 'news:%' then new.event_key end
 from public.auryn_stage_notify_settings s where s.user_id=new.user_id and s.settings->>'email'='true' and s.mailbox is not null
 on conflict do nothing;
 return new;
end $$;
drop trigger if exists auryn_stage_queue_observation on public.auryn_stage_alert_events;
create trigger auryn_stage_queue_observation after insert on public.auryn_stage_alert_events
for each row execute function public.auryn_stage_queue_observation();

-- Claim a small number of records. An interrupted tick may resume after its lease expires.
create or replace function public.auryn_stage_claim_alerts(p_limit int)
returns setof public.auryn_stage_notify_queue language sql set search_path='' as $$
 with selected as (
 select id from public.auryn_stage_notify_queue
 where status='waiting' and available<=now() and created>now()-interval '24 hours' and attempts<4
 order by available,created limit greatest(1,least(p_limit,12)) for update skip locked
 )
 update public.auryn_stage_notify_queue as j set available=now()+interval '90 seconds',lease=gen_random_uuid(),attempts=j.attempts+1
 from selected where selected.id=j.id returning j.*
$$;

create or replace function public.auryn_stage_scan_accounts()
returns table(user_id uuid,settings jsonb) language sql set search_path='' as $$
 with selected as (
 select s.user_id from public.auryn_stage_notify_settings s
 where s.settings->>'automatic'='true' and (s.last_scan is null or s.last_scan < now()-interval '4 minutes')
 order by s.last_scan nulls first,s.user_id limit 1 for update skip locked
 )
 update public.auryn_stage_notify_settings as p set last_scan=now()
 from selected where selected.user_id=p.user_id returning p.user_id,p.settings
$$;

-- Tickets are valid once, for two minutes. There is no permanent secret in a cron URL.
create or replace function public.auryn_stage_consume_tick(p_ticket uuid) returns boolean language plpgsql set search_path='' as $$
begin
 delete from public.auryn_stage_notify_ticks where ticket=p_ticket and expires>now();
 return found;
end $$;
revoke all on function public.auryn_stage_reserve_mail(), public.auryn_stage_attach_device(uuid,uuid,text,text,jsonb), public.auryn_stage_queue_observation(), public.auryn_stage_claim_alerts(int), public.auryn_stage_scan_accounts(), public.auryn_stage_consume_tick(uuid) from public,anon,authenticated;
grant execute on function public.auryn_stage_reserve_mail(), public.auryn_stage_attach_device(uuid,uuid,text,text,jsonb), public.auryn_stage_queue_observation(), public.auryn_stage_claim_alerts(int), public.auryn_stage_scan_accounts(), public.auryn_stage_consume_tick(uuid) to service_role;
create or replace function public.auryn_stage_queue_observation()
returns trigger language plpgsql set search_path='' as $$
declare
 prefs jsonb;
 recipient text;
begin
 if current_user <> 'service_role' then return new; end if;
 -- Serialize fan-out with consent changes, including an address change.
 select s.settings,s.mailbox into prefs,recipient
 from public.auryn_stage_notify_settings s where s.user_id=new.user_id for share;
 if new.rule_key='internal:holding-move'
    and (prefs @> '{"automatic":true,"holdingMoves":true}') is not true
 then return new; end if;
 if new.rule_key='internal:portfolio-brief'
    and (prefs @> '{"automatic":true,"portfolioBrief":true}') is not true
 then return new; end if;
 insert into public.auryn_stage_notify_queue(user_id,event_id,device_id,channel,title,detail,story_key)
 select new.user_id,new.id,d.id,d.platform,left(new.title,150),left(new.detail,800),
        -- The producer embeds the US session date. The existing unique
        -- story index scopes each first move to its user, channel and device.
        case when new.rule_key='internal:holding-move' and prefs @> '{"dailyMovePush":true}'
             then 'holding-day:' || split_part(new.event_key,':',2)
             when new.event_key like 'news:%' then new.event_key end
 from public.auryn_stage_notify_devices d
 where d.user_id=new.user_id and new.rule_key <> 'internal:portfolio-brief'
 union all
 select new.user_id,new.id,null::uuid,'email',left(new.title,150),left(new.detail,1500),
        case when new.event_key like 'news:%' then new.event_key end
 where prefs @> '{"email":true}' and nullif(recipient,'') is not null
   -- Old clients omit the restriction. Only an explicit false is equivalent.
   and (new.rule_key='internal:portfolio-brief' or not (prefs ? 'dailyEmailOnly')
        or prefs @> '{"dailyEmailOnly":false}')
 on conflict do nothing;
 return new;
end $$;

-- This runs in the same transaction as the settings write, never when the
-- scheduler only advances last_scan. Test emails have a null event_id.
create or replace function public.auryn_stage_cancel_pending_alerts()
returns trigger language plpgsql set search_path='' as $$
begin
 if old.mailbox is distinct from new.mailbox or nullif(new.mailbox,'') is null
    or (new.settings @> '{"email":true}') is not true then
   delete from public.auryn_stage_notify_queue
   where user_id=old.user_id and status='waiting' and channel='email';
 end if;
 delete from public.auryn_stage_notify_queue q using public.auryn_stage_alert_events e
 where q.user_id=old.user_id and q.status='waiting'
   and e.user_id=q.user_id and e.id=q.event_id
   and ((q.channel='email' and e.rule_key<>'internal:portfolio-brief'
         and new.settings ? 'dailyEmailOnly'
         and not (new.settings @> '{"dailyEmailOnly":false}'))
     or (e.rule_key='internal:holding-move'
         and (new.settings @> '{"automatic":true,"holdingMoves":true}') is not true)
     or (e.rule_key='internal:portfolio-brief'
         and (new.settings @> '{"automatic":true,"portfolioBrief":true}') is not true));
 return null;
end $$;
revoke all on function public.auryn_stage_queue_observation(), public.auryn_stage_cancel_pending_alerts()
 from public, anon, authenticated;
grant execute on function public.auryn_stage_queue_observation(), public.auryn_stage_cancel_pending_alerts()
 to service_role;
drop trigger if exists auryn_stage_cancel_pending_alerts on public.auryn_stage_notify_settings;
create trigger auryn_stage_cancel_pending_alerts after update of settings,mailbox or delete
 on public.auryn_stage_notify_settings for each row execute function public.auryn_stage_cancel_pending_alerts();
alter table public.auryn_stage_alert_events add column if not exists source_url text;
create table if not exists public.auryn_stage_signal_state(
 user_id uuid primary key references auth.users(id) on delete cascade,body jsonb not null
);
alter table public.auryn_stage_signal_state enable row level security;
revoke all on public.auryn_stage_signal_state from public,anon,authenticated;
grant select,insert,update,delete on public.auryn_stage_signal_state to service_role;
create or replace function public.auryn_stage_signal_gate() returns trigger language plpgsql set search_path='' as $$
declare k text; prefs jsonb; session_day date;
begin
 if new.event_id is null then return new; end if;
 select rule_key into k from public.auryn_stage_alert_events where id=new.event_id and user_id=new.user_id;
 if k is null or k='internal:smart-inbox' then return null; end if;
 if new.channel='email' then
   if k<>'internal:portfolio-brief' then return null; end if;
   session_day:=(now() at time zone 'America/Chicago')::date;
   new.available:=greatest(new.available,(session_day+time '16:30') at time zone 'America/Chicago');
   new.story_key:='close:'||session_day;
 elsif k like 'internal:smart-%' then
   select settings into prefs from public.auryn_stage_notify_settings where user_id=new.user_id;
   if (prefs @> '{"automatic":true}') is not true or coalesce(prefs#>>'{smart,mode}','Off')='Off' then return null; end if;
   if k<>'internal:smart-urgent' then
     perform pg_advisory_xact_lock(hashtextextended(new.user_id::text||new.device_id::text,74));
     if (select count(*) from public.auryn_stage_notify_queue q
       join public.auryn_stage_alert_events e on e.id=q.event_id
       where q.user_id=new.user_id and q.device_id=new.device_id
       and q.created>=date_trunc('day',now() at time zone 'America/Chicago') at time zone 'America/Chicago'
       and e.rule_key like 'internal:smart-%' and e.rule_key<>'internal:smart-urgent')>=6 then return null; end if;
   end if;
 end if;
 return new;
end $$;
revoke all on function public.auryn_stage_signal_gate() from public,anon,authenticated;
drop trigger if exists auryn_stage_signal_gate on public.auryn_stage_notify_queue;
create trigger auryn_stage_signal_gate before insert on public.auryn_stage_notify_queue for each row execute function public.auryn_stage_signal_gate();
create or replace function public.auryn_stage_signal_reset() returns trigger language plpgsql set search_path='' as $$
begin
 if old.settings->'smart' is distinct from new.settings->'smart' or old.settings->'automatic' is distinct from new.settings->'automatic' then
 delete from public.auryn_stage_notify_queue q using public.auryn_stage_alert_events e where q.user_id=old.user_id and q.status='waiting' and e.id=q.event_id and e.rule_key like 'internal:smart-%';
 delete from public.auryn_stage_signal_state where user_id=old.user_id;
 end if;
 return null;
end $$;
revoke all on function public.auryn_stage_signal_reset() from public,anon,authenticated;
drop trigger if exists auryn_stage_signal_reset on public.auryn_stage_notify_settings;
create trigger auryn_stage_signal_reset after update of settings or delete on public.auryn_stage_notify_settings for each row execute function public.auryn_stage_signal_reset();
-- Scheduled calls
create or replace function public.auryn_stage_notification_tick(force_check boolean default false)
returns bigint language plpgsql set search_path='' as $$
declare token uuid; request_id bigint;
begin
 delete from public.auryn_stage_notify_ticks where expires<=now();
 delete from public.auryn_stage_notify_queue where created<now()-interval '48 hours';
 delete from public.auryn_stage_mail_meter where day<current_date-70;
 if not force_check and not exists(select 1 from public.auryn_stage_notify_settings where settings->>'automatic'='true')
 and not exists(select 1 from public.auryn_stage_notify_queue where status='waiting' and available<=now() and attempts<4 and created>now()-interval '24 hours')
 then return null; end if;
 token:=gen_random_uuid();
 insert into public.auryn_stage_notify_ticks(ticket,expires) values(token,now()+interval '2 minutes');
 select net.http_post(
   url:='https://staging.auryninvest.com/api/jobs/notifications',
   headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||token::text),
   body:='{}'::jsonb,
   timeout_milliseconds:=59000
 ) into request_id;
 return request_id;
end $$;
revoke all on function public.auryn_stage_notification_tick(boolean) from public,anon,authenticated,service_role;
select cron.schedule('auryn-staging-notifications','*/5 * * * *','select public.auryn_stage_notification_tick()');
commit;
