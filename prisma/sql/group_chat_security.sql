-- =====================================================================
-- Mapstar Group Chat: Row Level Security + private storage bucket
-- Safe to run repeatedly.
-- =====================================================================

create or replace function public.mapstar_group_role(gid text, uid text)
returns text
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select "role"::text
  from "GroupMember"
  where "groupId" = gid and "userId" = uid
  limit 1;
$$;

create or replace function public.mapstar_is_group_member(gid text, uid text)
returns boolean
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select public.mapstar_group_role(gid, uid) is not null;
$$;

create or replace function public.mapstar_is_group_admin(gid text, uid text)
returns boolean
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select public.mapstar_group_role(gid, uid) = 'ADMIN';
$$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    grant execute on function public.mapstar_group_role(text, text) to authenticated;
    grant execute on function public.mapstar_is_group_member(text, text) to authenticated;
    grant execute on function public.mapstar_is_group_admin(text, text) to authenticated;
  end if;
end $$;

-- Enable RLS on every group-chat table
alter table "GroupChat" enable row level security;
alter table "GroupMember" enable row level security;
alter table "GroupInvite" enable row level security;
alter table "GroupJoinRequest" enable row level security;
alter table "GroupMessage" enable row level security;
alter table "GroupReaction" enable row level security;
alter table "GroupPoll" enable row level security;
alter table "GroupPollVote" enable row level security;
alter table "GroupEvent" enable row level security;
alter table "GroupEventRsvp" enable row level security;
alter table "GroupNotification" enable row level security;
alter table "GroupCall" enable row level security;
alter table "GroupCallParticipant" enable row level security;

-- GroupChat
drop policy if exists "mapstar_groupchat_select_member" on "GroupChat";
create policy "mapstar_groupchat_select_member" on "GroupChat" for select
  using (public.mapstar_is_group_member(id, auth.uid()::text));
drop policy if exists "mapstar_groupchat_insert_self" on "GroupChat";
create policy "mapstar_groupchat_insert_self" on "GroupChat" for insert
  with check ("createdById" = auth.uid()::text);
drop policy if exists "mapstar_groupchat_update_admin" on "GroupChat";
create policy "mapstar_groupchat_update_admin" on "GroupChat" for update
  using (public.mapstar_is_group_admin(id, auth.uid()::text))
  with check (public.mapstar_is_group_admin(id, auth.uid()::text));
drop policy if exists "mapstar_groupchat_delete_admin" on "GroupChat";
create policy "mapstar_groupchat_delete_admin" on "GroupChat" for delete
  using (public.mapstar_is_group_admin(id, auth.uid()::text));

-- GroupMember
drop policy if exists "mapstar_groupmember_select_member" on "GroupMember";
create policy "mapstar_groupmember_select_member" on "GroupMember" for select
  using (public.mapstar_is_group_member("groupId", auth.uid()::text));
drop policy if exists "mapstar_groupmember_insert_self_or_admin" on "GroupMember";
create policy "mapstar_groupmember_insert_self_or_admin" on "GroupMember" for insert
  with check ("userId" = auth.uid()::text or public.mapstar_is_group_admin("groupId", auth.uid()::text));
drop policy if exists "mapstar_groupmember_update_self_or_admin" on "GroupMember";
create policy "mapstar_groupmember_update_self_or_admin" on "GroupMember" for update
  using ("userId" = auth.uid()::text or public.mapstar_is_group_admin("groupId", auth.uid()::text))
  with check ("userId" = auth.uid()::text or public.mapstar_is_group_admin("groupId", auth.uid()::text));
drop policy if exists "mapstar_groupmember_delete_self_or_admin" on "GroupMember";
create policy "mapstar_groupmember_delete_self_or_admin" on "GroupMember" for delete
  using ("userId" = auth.uid()::text or public.mapstar_is_group_admin("groupId", auth.uid()::text));

-- GroupInvite
drop policy if exists "mapstar_groupinvite_select_member" on "GroupInvite";
create policy "mapstar_groupinvite_select_member" on "GroupInvite" for select
  using (public.mapstar_is_group_admin("groupId", auth.uid()::text) or "createdById" = auth.uid()::text);
drop policy if exists "mapstar_groupinvite_insert_member" on "GroupInvite";
create policy "mapstar_groupinvite_insert_member" on "GroupInvite" for insert
  with check (
    "createdById" = auth.uid()::text
    and (
      public.mapstar_is_group_admin("groupId", auth.uid()::text)
      or exists (
        select 1 from "GroupChat" g
        where g.id = "groupId" and g."allowMemberInvites" = true
          and public.mapstar_is_group_member(g.id, auth.uid()::text)
      )
    )
  );
drop policy if exists "mapstar_groupinvite_update_owner" on "GroupInvite";
create policy "mapstar_groupinvite_update_owner" on "GroupInvite" for update
  using ("createdById" = auth.uid()::text or public.mapstar_is_group_admin("groupId", auth.uid()::text));
drop policy if exists "mapstar_groupinvite_delete_owner" on "GroupInvite";
create policy "mapstar_groupinvite_delete_owner" on "GroupInvite" for delete
  using ("createdById" = auth.uid()::text or public.mapstar_is_group_admin("groupId", auth.uid()::text));

-- GroupJoinRequest
drop policy if exists "mapstar_groupjoinrequest_select" on "GroupJoinRequest";
create policy "mapstar_groupjoinrequest_select" on "GroupJoinRequest" for select
  using ("userId" = auth.uid()::text or public.mapstar_is_group_admin("groupId", auth.uid()::text));
drop policy if exists "mapstar_groupjoinrequest_insert_self" on "GroupJoinRequest";
create policy "mapstar_groupjoinrequest_insert_self" on "GroupJoinRequest" for insert
  with check ("userId" = auth.uid()::text);
drop policy if exists "mapstar_groupjoinrequest_update" on "GroupJoinRequest";
create policy "mapstar_groupjoinrequest_update" on "GroupJoinRequest" for update
  using ("userId" = auth.uid()::text or public.mapstar_is_group_admin("groupId", auth.uid()::text));
drop policy if exists "mapstar_groupjoinrequest_delete" on "GroupJoinRequest";
create policy "mapstar_groupjoinrequest_delete" on "GroupJoinRequest" for delete
  using ("userId" = auth.uid()::text or public.mapstar_is_group_admin("groupId", auth.uid()::text));

-- GroupMessage
drop policy if exists "mapstar_groupmessage_select_member" on "GroupMessage";
create policy "mapstar_groupmessage_select_member" on "GroupMessage" for select
  using (public.mapstar_is_group_member("groupId", auth.uid()::text));
drop policy if exists "mapstar_groupmessage_insert_member" on "GroupMessage";
create policy "mapstar_groupmessage_insert_member" on "GroupMessage" for insert
  with check ("senderId" = auth.uid()::text and public.mapstar_is_group_member("groupId", auth.uid()::text));
drop policy if exists "mapstar_groupmessage_update_owner_admin" on "GroupMessage";
create policy "mapstar_groupmessage_update_owner_admin" on "GroupMessage" for update
  using ("senderId" = auth.uid()::text or public.mapstar_is_group_admin("groupId", auth.uid()::text));
drop policy if exists "mapstar_groupmessage_delete_owner_admin" on "GroupMessage";
create policy "mapstar_groupmessage_delete_owner_admin" on "GroupMessage" for delete
  using ("senderId" = auth.uid()::text or public.mapstar_is_group_admin("groupId", auth.uid()::text));

-- GroupReaction
drop policy if exists "mapstar_groupreaction_select_member" on "GroupReaction";
create policy "mapstar_groupreaction_select_member" on "GroupReaction" for select
  using (exists (
    select 1 from "GroupMessage" m
    where m.id = "messageId" and public.mapstar_is_group_member(m."groupId", auth.uid()::text)
  ));
drop policy if exists "mapstar_groupreaction_insert_self" on "GroupReaction";
create policy "mapstar_groupreaction_insert_self" on "GroupReaction" for insert
  with check ("userId" = auth.uid()::text and exists (
    select 1 from "GroupMessage" m
    where m.id = "messageId" and public.mapstar_is_group_member(m."groupId", auth.uid()::text)
  ));
drop policy if exists "mapstar_groupreaction_delete_self" on "GroupReaction";
create policy "mapstar_groupreaction_delete_self" on "GroupReaction" for delete
  using ("userId" = auth.uid()::text);

-- GroupPoll
drop policy if exists "mapstar_grouppoll_select_member" on "GroupPoll";
create policy "mapstar_grouppoll_select_member" on "GroupPoll" for select
  using (public.mapstar_is_group_member("groupId", auth.uid()::text));
drop policy if exists "mapstar_grouppoll_insert_member" on "GroupPoll";
create policy "mapstar_grouppoll_insert_member" on "GroupPoll" for insert
  with check ("createdById" = auth.uid()::text and public.mapstar_is_group_member("groupId", auth.uid()::text));
drop policy if exists "mapstar_grouppoll_update_owner_admin" on "GroupPoll";
create policy "mapstar_grouppoll_update_owner_admin" on "GroupPoll" for update
  using ("createdById" = auth.uid()::text or public.mapstar_is_group_admin("groupId", auth.uid()::text));
drop policy if exists "mapstar_grouppoll_delete_owner_admin" on "GroupPoll";
create policy "mapstar_grouppoll_delete_owner_admin" on "GroupPoll" for delete
  using ("createdById" = auth.uid()::text or public.mapstar_is_group_admin("groupId", auth.uid()::text));

-- GroupPollVote
drop policy if exists "mapstar_grouppollvote_select_member" on "GroupPollVote";
create policy "mapstar_grouppollvote_select_member" on "GroupPollVote" for select
  using (exists (
    select 1 from "GroupPoll" p
    where p.id = "pollId" and public.mapstar_is_group_member(p."groupId", auth.uid()::text)
  ));
drop policy if exists "mapstar_grouppollvote_insert_self" on "GroupPollVote";
create policy "mapstar_grouppollvote_insert_self" on "GroupPollVote" for insert
  with check ("userId" = auth.uid()::text and exists (
    select 1 from "GroupPoll" p
    where p.id = "pollId" and public.mapstar_is_group_member(p."groupId", auth.uid()::text)
  ));
drop policy if exists "mapstar_grouppollvote_delete_self" on "GroupPollVote";
create policy "mapstar_grouppollvote_delete_self" on "GroupPollVote" for delete
  using ("userId" = auth.uid()::text);

-- GroupEvent
drop policy if exists "mapstar_groupevent_select_member" on "GroupEvent";
create policy "mapstar_groupevent_select_member" on "GroupEvent" for select
  using (public.mapstar_is_group_member("groupId", auth.uid()::text));
drop policy if exists "mapstar_groupevent_insert_member" on "GroupEvent";
create policy "mapstar_groupevent_insert_member" on "GroupEvent" for insert
  with check ("createdById" = auth.uid()::text and public.mapstar_is_group_member("groupId", auth.uid()::text));
drop policy if exists "mapstar_groupevent_update_owner_admin" on "GroupEvent";
create policy "mapstar_groupevent_update_owner_admin" on "GroupEvent" for update
  using ("createdById" = auth.uid()::text or public.mapstar_is_group_admin("groupId", auth.uid()::text));
drop policy if exists "mapstar_groupevent_delete_owner_admin" on "GroupEvent";
create policy "mapstar_groupevent_delete_owner_admin" on "GroupEvent" for delete
  using ("createdById" = auth.uid()::text or public.mapstar_is_group_admin("groupId", auth.uid()::text));

-- GroupEventRsvp
drop policy if exists "mapstar_groupeventrsvp_select_member" on "GroupEventRsvp";
create policy "mapstar_groupeventrsvp_select_member" on "GroupEventRsvp" for select
  using (exists (
    select 1 from "GroupEvent" e
    where e.id = "eventId" and public.mapstar_is_group_member(e."groupId", auth.uid()::text)
  ));
drop policy if exists "mapstar_groupeventrsvp_insert_self" on "GroupEventRsvp";
create policy "mapstar_groupeventrsvp_insert_self" on "GroupEventRsvp" for insert
  with check ("userId" = auth.uid()::text and exists (
    select 1 from "GroupEvent" e
    where e.id = "eventId" and public.mapstar_is_group_member(e."groupId", auth.uid()::text)
  ));
drop policy if exists "mapstar_groupeventrsvp_update" on "GroupEventRsvp";
create policy "mapstar_groupeventrsvp_update" on "GroupEventRsvp" for update
  using (
    "userId" = auth.uid()::text
    or exists (
      select 1 from "GroupEvent" e
      where e.id = "eventId" and public.mapstar_is_group_admin(e."groupId", auth.uid()::text)
    )
  );
drop policy if exists "mapstar_groupeventrsvp_delete" on "GroupEventRsvp";
create policy "mapstar_groupeventrsvp_delete" on "GroupEventRsvp" for delete
  using ("userId" = auth.uid()::text);

-- GroupNotification (own rows only)
drop policy if exists "mapstar_groupnotification_select_own" on "GroupNotification";
create policy "mapstar_groupnotification_select_own" on "GroupNotification" for select
  using ("userId" = auth.uid()::text);
drop policy if exists "mapstar_groupnotification_update_own" on "GroupNotification";
create policy "mapstar_groupnotification_update_own" on "GroupNotification" for update
  using ("userId" = auth.uid()::text);
drop policy if exists "mapstar_groupnotification_delete_own" on "GroupNotification";
create policy "mapstar_groupnotification_delete_own" on "GroupNotification" for delete
  using ("userId" = auth.uid()::text);

-- GroupCall
drop policy if exists "mapstar_groupcall_select_member" on "GroupCall";
create policy "mapstar_groupcall_select_member" on "GroupCall" for select
  using (public.mapstar_is_group_member("groupId", auth.uid()::text));
drop policy if exists "mapstar_groupcall_insert_member" on "GroupCall";
create policy "mapstar_groupcall_insert_member" on "GroupCall" for insert
  with check ("createdById" = auth.uid()::text and public.mapstar_is_group_member("groupId", auth.uid()::text));
drop policy if exists "mapstar_groupcall_update_owner_admin" on "GroupCall";
create policy "mapstar_groupcall_update_owner_admin" on "GroupCall" for update
  using ("createdById" = auth.uid()::text or public.mapstar_is_group_admin("groupId", auth.uid()::text));
drop policy if exists "mapstar_groupcall_delete_owner_admin" on "GroupCall";
create policy "mapstar_groupcall_delete_owner_admin" on "GroupCall" for delete
  using ("createdById" = auth.uid()::text or public.mapstar_is_group_admin("groupId", auth.uid()::text));

-- GroupCallParticipant
drop policy if exists "mapstar_groupcallparticipant_select_member" on "GroupCallParticipant";
create policy "mapstar_groupcallparticipant_select_member" on "GroupCallParticipant" for select
  using (exists (
    select 1 from "GroupCall" c
    where c.id = "callId" and public.mapstar_is_group_member(c."groupId", auth.uid()::text)
  ));
drop policy if exists "mapstar_groupcallparticipant_insert_self" on "GroupCallParticipant";
create policy "mapstar_groupcallparticipant_insert_self" on "GroupCallParticipant" for insert
  with check ("userId" = auth.uid()::text and exists (
    select 1 from "GroupCall" c
    where c.id = "callId" and public.mapstar_is_group_member(c."groupId", auth.uid()::text)
  ));
drop policy if exists "mapstar_groupcallparticipant_update_self" on "GroupCallParticipant";
create policy "mapstar_groupcallparticipant_update_self" on "GroupCallParticipant" for update
  using ("userId" = auth.uid()::text);
drop policy if exists "mapstar_groupcallparticipant_delete_self" on "GroupCallParticipant";
create policy "mapstar_groupcallparticipant_delete_self" on "GroupCallParticipant" for delete
  using ("userId" = auth.uid()::text);

-- Private group-media bucket + storage read policy
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('group-media', 'group-media', false, 52428800)
    on conflict (id) do update set public = false, file_size_limit = 52428800;
  end if;
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'objects') then
    execute 'drop policy if exists "mapstar_group_media_read" on storage.objects';
    execute $p$
      create policy "mapstar_group_media_read" on storage.objects for select
      using (
        bucket_id = 'group-media'
        and public.mapstar_is_group_member(split_part(name, '/', 1), auth.uid()::text)
      )
    $p$;
  end if;
end $$;
