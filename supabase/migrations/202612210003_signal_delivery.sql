-- After 202612210002. Existing individual email subscriptions are paused.
begin;
grant select(user_id,symbol) on public.watchlist_items to service_role;
alter table public.auryn_alert_events add column if not exists source_url text;
create table if not exists public.auryn_signal_state(
 user_id uuid primary key references auth.users(id) on delete cascade,body jsonb not null
);
alter table public.auryn_signal_state enable row level security;
revoke all on public.auryn_signal_state from public,anon,authenticated;
grant select,insert,update,delete on public.auryn_signal_state to service_role;
create or replace function public.auryn_signal_gate() returns trigger language plpgsql set search_path='' as $$
declare k text; prefs jsonb; session_day date;
begin
 if new.event_id is null then return new; end if;
 select rule_key into k from public.auryn_alert_events where id=new.event_id and user_id=new.user_id;
 if k is null or k='internal:smart-inbox' then return null; end if;
 if new.channel='email' then
   if k<>'internal:portfolio-brief' then return null; end if;
   session_day:=(now() at time zone 'America/Chicago')::date;
   new.available:=greatest(new.available,(session_day+time '16:30') at time zone 'America/Chicago');
   new.story_key:='close:'||session_day;
 elsif k like 'internal:smart-%' then
   select settings into prefs from public.auryn_notify_settings where user_id=new.user_id;
   if (prefs @> '{"automatic":true}') is not true or coalesce(prefs#>>'{smart,mode}','Off')='Off' then return null; end if;
   if k<>'internal:smart-urgent' then
     perform pg_advisory_xact_lock(hashtextextended(new.user_id::text||new.device_id::text,74));
     if (select count(*) from public.auryn_notify_queue q
       join public.auryn_alert_events e on e.id=q.event_id
       where q.user_id=new.user_id and q.device_id=new.device_id
       and q.created>=date_trunc('day',now() at time zone 'America/Chicago') at time zone 'America/Chicago'
       and e.rule_key like 'internal:smart-%' and e.rule_key<>'internal:smart-urgent')>=6 then return null; end if;
   end if;
 end if;
 return new;
end $$;
revoke all on function public.auryn_signal_gate() from public,anon,authenticated;
drop trigger if exists auryn_signal_gate on public.auryn_notify_queue;
create trigger auryn_signal_gate before insert on public.auryn_notify_queue for each row execute function public.auryn_signal_gate();
create or replace function public.auryn_signal_reset() returns trigger language plpgsql set search_path='' as $$
begin
 if old.settings->'smart' is distinct from new.settings->'smart' or old.settings->'automatic' is distinct from new.settings->'automatic' then
 delete from public.auryn_notify_queue q using public.auryn_alert_events e where q.user_id=old.user_id and q.status='waiting' and e.id=q.event_id and e.rule_key like 'internal:smart-%';
 delete from public.auryn_signal_state where user_id=old.user_id;
 end if;
 return null;
end $$;
revoke all on function public.auryn_signal_reset() from public,anon,authenticated;
drop trigger if exists auryn_signal_reset on public.auryn_notify_settings;
create trigger auryn_signal_reset after update of settings or delete on public.auryn_notify_settings for each row execute function public.auryn_signal_reset();
delete from public.auryn_notify_queue q using public.auryn_alert_events e
where q.event_id=e.id and q.channel='email' and q.status='waiting' and e.rule_key<>'internal:portfolio-brief';
update public.auryn_notify_settings set settings=settings || case when settings @> '{"portfolioBrief":true}' then '{"dailyEmailOnly":true}'::jsonb else '{"email":false,"dailyEmailOnly":false}'::jsonb end where settings @> '{"email":true}';
commit;
