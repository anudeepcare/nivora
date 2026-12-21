-- Schedule only the isolated notifications job. Never invokes paper trading or other jobs.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create or replace function public.auryn_notification_tick(force_check boolean default false)
returns bigint language plpgsql set search_path='' as $$
declare token uuid; request_id bigint;
begin
 delete from public.auryn_notify_ticks where expires<=now();
 delete from public.auryn_notify_queue where created<now()-interval '48 hours';
 delete from public.auryn_mail_meter where day<current_date-70;
 if not force_check and not exists(select 1 from public.auryn_notify_settings where settings->>'automatic'='true')
 and not exists(select 1 from public.auryn_notify_queue where status='waiting' and available<=now() and attempts<4 and created>now()-interval '24 hours')
 then return null; end if;
 token:=gen_random_uuid();
 insert into public.auryn_notify_ticks(ticket,expires) values(token,now()+interval '2 minutes');
 select net.http_post(
   url:='https://www.auryninvest.com/api/jobs/notifications',
   headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||token::text),
   body:='{}'::jsonb,
   timeout_milliseconds:=59000
 ) into request_id;
 return request_id;
end $$;
revoke all on function public.auryn_notification_tick(boolean) from public,anon,authenticated,service_role;
select cron.schedule('auryn-notifications-pilot','*/5 * * * *','select public.auryn_notification_tick()');
