begin;
create table if not exists public.auryn_note_history(
 id bigint generated always as identity primary key,
 user_id uuid not null, kind text not null check(kind='note'), key text not null,
 saved_at timestamptz not null, body jsonb not null,
 foreign key(user_id,kind,key) references public.auryn_documents(user_id,kind,key) on delete cascade on update cascade
);
create index if not exists auryn_history_recent on public.auryn_note_history(user_id,key,id desc);
alter table public.auryn_note_history enable row level security;
revoke all on public.auryn_note_history from public,anon,authenticated;
grant select on public.auryn_note_history to authenticated;
drop policy if exists read_own_history on public.auryn_note_history;
create policy read_own_history on public.auryn_note_history for select to authenticated using (user_id=(select auth.uid()));
create or replace function public.auryn_archive_note() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.kind='note' and old.kind='note' and new.body is distinct from old.body and new.user_id=old.user_id and new.key=old.key then
   insert into public.auryn_note_history(user_id,kind,key,saved_at,body) values(old.user_id,'note',old.key,old.updated_at,old.body);
   delete from public.auryn_note_history h where h.user_id=new.user_id and h.key=new.key and h.id in (
    select id from public.auryn_note_history where user_id=new.user_id and key=new.key order by id desc offset 20
   );
 end if;
 return new;
end;$$;
revoke all on function public.auryn_archive_note() from public,anon,authenticated;
drop trigger if exists auryn_archive_note_change on public.auryn_documents;
create trigger auryn_archive_note_change after update of body on public.auryn_documents for each row execute function public.auryn_archive_note();
commit;
