-- Apply after 202612200001_alerts_delivery.sql. Existing inbox rows and
-- delivery history are retained. Only undelivered queue entries are removed.
begin;

-- The worker uses rule_key to enforce channel consent. Members can still
-- acknowledge their own events through the existing row-level policy.
revoke update on public.auryn_alert_events from public, anon, authenticated;
grant update(read_at) on public.auryn_alert_events to authenticated;
grant select(user_id, symbol, shares, asset_type, currency)
 on public.portfolio_positions to service_role;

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
        case when new.event_key like 'news:%' then new.event_key end
 from public.auryn_notify_devices d
 where d.user_id=new.user_id and new.rule_key <> 'internal:portfolio-brief'
 union all
 select new.user_id,new.id,null::uuid,'email',left(new.title,150),left(new.detail,1500),
        case when new.event_key like 'news:%' then new.event_key end
 where prefs @> '{"email":true}' and nullif(recipient,'') is not null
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
   and ((e.rule_key='internal:holding-move'
         and (new.settings @> '{"automatic":true,"holdingMoves":true}') is not true)
     or (e.rule_key='internal:portfolio-brief'
         and (new.settings @> '{"automatic":true,"portfolioBrief":true}') is not true));
 return null;
end $$;
revoke all on function public.auryn_queue_observation(), public.auryn_cancel_pending_alerts()
 from public, anon, authenticated;
grant execute on function public.auryn_queue_observation(), public.auryn_cancel_pending_alerts()
 to service_role;
drop trigger if exists auryn_cancel_pending_alerts on public.auryn_notify_settings;
create trigger auryn_cancel_pending_alerts after update of settings,mailbox or delete
 on public.auryn_notify_settings for each row execute function public.auryn_cancel_pending_alerts();

-- Older deployments queued a push for every event. Retire obsolete work
-- already waiting at upgrade without resending anything.
delete from public.auryn_notify_queue q using public.auryn_alert_events e
where q.status='waiting' and e.user_id=q.user_id and e.id=q.event_id
  and e.rule_key in ('internal:holding-move','internal:portfolio-brief')
  and not exists (
    select 1 from public.auryn_notify_settings s where s.user_id=q.user_id
    and (q.channel<>'email' or (s.settings @> '{"email":true}' and nullif(s.mailbox,'') is not null))
    and ((e.rule_key='internal:holding-move' and s.settings @> '{"automatic":true,"holdingMoves":true}')
      or (e.rule_key='internal:portfolio-brief' and q.channel='email'
          and s.settings @> '{"automatic":true,"portfolioBrief":true}'))
  );
commit;
