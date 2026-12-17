-- CreateEnum
CREATE TYPE "GroupRole" AS ENUM ('ADMIN', 'MEMBER');

-- CreateEnum
CREATE TYPE "GroupMessageType" AS ENUM ('TEXT', 'IMAGE', 'VIDEO', 'AUDIO', 'FILE', 'GIF', 'STICKER', 'POLL', 'EVENT', 'SYSTEM', 'CALL');

-- CreateEnum
CREATE TYPE "GroupJoinRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "GroupRsvpStatus" AS ENUM ('GOING', 'MAYBE', 'NOT_GOING');

-- CreateTable
CREATE TABLE "GroupChat" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "avatarUrl" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "maxMembers" INTEGER NOT NULL DEFAULT 256,
    "requireApproval" BOOLEAN NOT NULL DEFAULT true,
    "isPrivate" BOOLEAN NOT NULL DEFAULT true,
    "allowMemberInvites" BOOLEAN NOT NULL DEFAULT true,
    "allowMemberPolls" BOOLEAN NOT NULL DEFAULT true,
    "allowMemberEvents" BOOLEAN NOT NULL DEFAULT true,
    "allowMemberMedia" BOOLEAN NOT NULL DEFAULT true,
    "allowMemberPins" BOOLEAN NOT NULL DEFAULT false,
    "allowMemberCalls" BOOLEAN NOT NULL DEFAULT true,
    "disappearingSeconds" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "GroupChat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupMember" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "GroupRole" NOT NULL DEFAULT 'MEMBER',
    "label" TEXT,
    "invitedById" TEXT,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastReadAt" TIMESTAMP(3),
    "lastDeliveredAt" TIMESTAMP(3),
    "lastSeenAt" TIMESTAMP(3),
    "typingUntil" TIMESTAMP(3),
    "notifications" TEXT NOT NULL DEFAULT 'ALL',
    "mutedUntil" TIMESTAMP(3),

    CONSTRAINT "GroupMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupInvite" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "maxUses" INTEGER,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GroupInvite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupJoinRequest" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "GroupJoinRequestStatus" NOT NULL DEFAULT 'PENDING',
    "inviteId" TEXT,
    "message" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GroupJoinRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupMessage" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "senderName" TEXT NOT NULL,
    "senderRole" "UserRole" NOT NULL DEFAULT 'MEMBER',
    "type" "GroupMessageType" NOT NULL DEFAULT 'TEXT',
    "content" TEXT NOT NULL DEFAULT '',
    "mediaUrl" TEXT,
    "mediaMime" TEXT,
    "mediaName" TEXT,
    "mediaSize" INTEGER,
    "durationSec" DOUBLE PRECISION,
    "replyToId" TEXT,
    "forwardedFrom" TEXT,
    "mentions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "editedAt" TIMESTAMP(3),
    "pinnedAt" TIMESTAMP(3),
    "pinnedById" TEXT,
    "isAnnouncement" BOOLEAN NOT NULL DEFAULT false,
    "metadata" JSONB,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GroupMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupReaction" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GroupReaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupPoll" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "messageId" TEXT,
    "createdById" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "options" JSONB NOT NULL,
    "allowsMultiple" BOOLEAN NOT NULL DEFAULT false,
    "closesAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GroupPoll_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupPollVote" (
    "id" TEXT NOT NULL,
    "pollId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "optionId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GroupPollVote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupEvent" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "messageId" TEXT,
    "createdById" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "location" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3),
    "reminderMinutes" INTEGER NOT NULL DEFAULT 15,
    "reminderSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GroupEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupEventRsvp" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "GroupRsvpStatus" NOT NULL DEFAULT 'GOING',
    "checkedInAt" TIMESTAMP(3),
    "checkedInById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GroupEventRsvp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupNotification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "data" JSONB,
    "count" INTEGER NOT NULL DEFAULT 1,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GroupNotification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupCall" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'VOICE',
    "roomName" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "GroupCall_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupCallParticipant" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftAt" TIMESTAMP(3),

    CONSTRAINT "GroupCallParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GroupChat_updatedAt_idx" ON "GroupChat"("updatedAt");

-- CreateIndex
CREATE INDEX "GroupChat_createdById_idx" ON "GroupChat"("createdById");

-- CreateIndex
CREATE INDEX "GroupMember_userId_idx" ON "GroupMember"("userId");

-- CreateIndex
CREATE INDEX "GroupMember_groupId_role_idx" ON "GroupMember"("groupId", "role");

-- CreateIndex
CREATE UNIQUE INDEX "GroupMember_groupId_userId_key" ON "GroupMember"("groupId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "GroupInvite_token_key" ON "GroupInvite"("token");

-- CreateIndex
CREATE INDEX "GroupInvite_groupId_idx" ON "GroupInvite"("groupId");

-- CreateIndex
CREATE INDEX "GroupJoinRequest_groupId_status_idx" ON "GroupJoinRequest"("groupId", "status");

-- CreateIndex
CREATE INDEX "GroupJoinRequest_userId_idx" ON "GroupJoinRequest"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "GroupJoinRequest_groupId_userId_key" ON "GroupJoinRequest"("groupId", "userId");

-- CreateIndex
CREATE INDEX "GroupMessage_groupId_createdAt_idx" ON "GroupMessage"("groupId", "createdAt");

-- CreateIndex
CREATE INDEX "GroupMessage_groupId_pinnedAt_idx" ON "GroupMessage"("groupId", "pinnedAt");

-- CreateIndex
CREATE INDEX "GroupMessage_replyToId_idx" ON "GroupMessage"("replyToId");

-- CreateIndex
CREATE INDEX "GroupMessage_groupId_expiresAt_idx" ON "GroupMessage"("groupId", "expiresAt");

-- CreateIndex
CREATE INDEX "GroupReaction_messageId_idx" ON "GroupReaction"("messageId");

-- CreateIndex
CREATE UNIQUE INDEX "GroupReaction_messageId_userId_emoji_key" ON "GroupReaction"("messageId", "userId", "emoji");

-- CreateIndex
CREATE UNIQUE INDEX "GroupPoll_messageId_key" ON "GroupPoll"("messageId");

-- CreateIndex
CREATE INDEX "GroupPoll_groupId_idx" ON "GroupPoll"("groupId");

-- CreateIndex
CREATE INDEX "GroupPollVote_pollId_idx" ON "GroupPollVote"("pollId");

-- CreateIndex
CREATE INDEX "GroupPollVote_userId_idx" ON "GroupPollVote"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "GroupPollVote_pollId_userId_optionId_key" ON "GroupPollVote"("pollId", "userId", "optionId");

-- CreateIndex
CREATE UNIQUE INDEX "GroupEvent_messageId_key" ON "GroupEvent"("messageId");

-- CreateIndex
CREATE INDEX "GroupEvent_groupId_startsAt_idx" ON "GroupEvent"("groupId", "startsAt");

-- CreateIndex
CREATE INDEX "GroupEvent_reminderSentAt_startsAt_idx" ON "GroupEvent"("reminderSentAt", "startsAt");

-- CreateIndex
CREATE INDEX "GroupEventRsvp_eventId_idx" ON "GroupEventRsvp"("eventId");

-- CreateIndex
CREATE INDEX "GroupEventRsvp_userId_idx" ON "GroupEventRsvp"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "GroupEventRsvp_eventId_userId_key" ON "GroupEventRsvp"("eventId", "userId");

-- CreateIndex
CREATE INDEX "GroupNotification_userId_readAt_createdAt_idx" ON "GroupNotification"("userId", "readAt", "createdAt");

-- CreateIndex
CREATE INDEX "GroupNotification_userId_groupId_type_idx" ON "GroupNotification"("userId", "groupId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "GroupCall_roomName_key" ON "GroupCall"("roomName");

-- CreateIndex
CREATE INDEX "GroupCall_groupId_status_idx" ON "GroupCall"("groupId", "status");

-- CreateIndex
CREATE INDEX "GroupCall_createdById_idx" ON "GroupCall"("createdById");

-- CreateIndex
CREATE INDEX "GroupCallParticipant_callId_idx" ON "GroupCallParticipant"("callId");

-- CreateIndex
CREATE INDEX "GroupCallParticipant_userId_idx" ON "GroupCallParticipant"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "GroupCallParticipant_callId_userId_key" ON "GroupCallParticipant"("callId", "userId");

-- AddForeignKey
ALTER TABLE "GroupChat" ADD CONSTRAINT "GroupChat_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupMember" ADD CONSTRAINT "GroupMember_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "GroupChat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupMember" ADD CONSTRAINT "GroupMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupInvite" ADD CONSTRAINT "GroupInvite_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "GroupChat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupInvite" ADD CONSTRAINT "GroupInvite_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupJoinRequest" ADD CONSTRAINT "GroupJoinRequest_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "GroupChat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupJoinRequest" ADD CONSTRAINT "GroupJoinRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupJoinRequest" ADD CONSTRAINT "GroupJoinRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupMessage" ADD CONSTRAINT "GroupMessage_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "GroupChat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupMessage" ADD CONSTRAINT "GroupMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupMessage" ADD CONSTRAINT "GroupMessage_replyToId_fkey" FOREIGN KEY ("replyToId") REFERENCES "GroupMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupReaction" ADD CONSTRAINT "GroupReaction_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "GroupMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupReaction" ADD CONSTRAINT "GroupReaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupPoll" ADD CONSTRAINT "GroupPoll_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "GroupChat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupPoll" ADD CONSTRAINT "GroupPoll_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "GroupMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupPoll" ADD CONSTRAINT "GroupPoll_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupPollVote" ADD CONSTRAINT "GroupPollVote_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "GroupPoll"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupPollVote" ADD CONSTRAINT "GroupPollVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupEvent" ADD CONSTRAINT "GroupEvent_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "GroupChat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupEvent" ADD CONSTRAINT "GroupEvent_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "GroupMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupEvent" ADD CONSTRAINT "GroupEvent_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupEventRsvp" ADD CONSTRAINT "GroupEventRsvp_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "GroupEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupEventRsvp" ADD CONSTRAINT "GroupEventRsvp_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupNotification" ADD CONSTRAINT "GroupNotification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupNotification" ADD CONSTRAINT "GroupNotification_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "GroupChat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupCall" ADD CONSTRAINT "GroupCall_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "GroupChat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupCall" ADD CONSTRAINT "GroupCall_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupCallParticipant" ADD CONSTRAINT "GroupCallParticipant_callId_fkey" FOREIGN KEY ("callId") REFERENCES "GroupCall"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupCallParticipant" ADD CONSTRAINT "GroupCallParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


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
