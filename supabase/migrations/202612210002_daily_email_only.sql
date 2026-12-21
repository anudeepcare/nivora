-- Apply after 202612210001_alert_privacy.sql. Keep its service-only triggers,
-- permissions, recipient checks and legacy push behavior. Serialize the cutover with
-- event and preference writers so no pre-upgrade insert misses the cleanup.
begin;
lock table public.auryn_alert_events, public.auryn_notify_settings in share row exclusive mode;

create or replace function public.auryn_queue_observation()
returns trigger language plpgsql set search_path='' as $$
declare
 prefs jsonb;
 recipient text;
begin
 if current_user <> 'service_role' then return new; end if;
 -- Serialize fan-out with consent changes, including an address change.
 select s.settings,s.mailbox into prefs,recipient
 from public.auryn_notify_settings s where s.user_id=new.user_id for share;
 if new.rule_key='internal:holding-move'
    and (prefs @> '{"automatic":true,"holdingMoves":true}') is not true
 then return new; end if;
 if new.rule_key='internal:portfolio-brief'
    and (prefs @> '{"automatic":true,"portfolioBrief":true}') is not true
 then return new; end if;
 insert into public.auryn_notify_queue(user_id,event_id,device_id,channel,title,detail,story_key)
 select new.user_id,new.id,d.id,d.platform,left(new.title,150),left(new.detail,800),
        -- The producer embeds the US session date. The existing unique
        -- story index scopes each first move to its user, channel and device.
        case when new.rule_key='internal:holding-move' and prefs @> '{"dailyMovePush":true}'
             then 'holding-day:' || split_part(new.event_key,':',2)
             when new.event_key like 'news:%' then new.event_key end
 from public.auryn_notify_devices d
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
create or replace function public.auryn_cancel_pending_alerts()
returns trigger language plpgsql set search_path='' as $$
begin
 if old.mailbox is distinct from new.mailbox or nullif(new.mailbox,'') is null
    or (new.settings @> '{"email":true}') is not true then
   delete from public.auryn_notify_queue
   where user_id=old.user_id and status='waiting' and channel='email';
 end if;
 delete from public.auryn_notify_queue q using public.auryn_alert_events e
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

-- Include leased and deferred jobs. Keep tests (null event_id), inbox records,
-- pushes, sent history and the closing email. Do not replay on a later opt-in.
delete from public.auryn_notify_queue q
using public.auryn_notify_settings s, public.auryn_alert_events e
where q.status='waiting' and q.channel='email'
  and q.user_id=s.user_id and q.user_id=e.user_id and q.event_id=e.id
  and e.rule_key<>'internal:portfolio-brief'
  and s.settings ? 'dailyEmailOnly'
  and not (s.settings @> '{"dailyEmailOnly":false}');
commit;
