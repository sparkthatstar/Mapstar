export interface GroupSummary {
  id: string
  name: string
  description: string | null
  avatarUrl: string | null
  memberCount: number
  lastMessage: string
  lastMessageAt: string
  unreadCount: number
  myRole: 'ADMIN' | 'MEMBER'
  isAdmin: boolean
  notifications: 'ALL' | 'MENTIONS' | 'NONE' | string
  mutedUntil: string | null
  lastSeenAt: string | null
  typing: boolean
  onlineCount: number
  disappearingSeconds: number
  requireApproval: boolean
  isPrivate?: boolean
  createdById?: string
}

export interface PublicGroupDiscovery {
  id: string
  name: string
  description: string | null
  avatarUrl: string | null
  memberCount: number
  maxMembers: number
  requireApproval: boolean
  isPrivate: boolean
  isMember: boolean
  createdAt: string
  updatedAt: string
}

export interface GroupMemberInfo {
  id: string
  userId: string
  name: string
  email: string | null
  avatarUrl: string | null
  platformRole: string
  role: 'ADMIN' | 'MEMBER'
  label: string | null
  joinedAt: string
  online: boolean
  lastSeenAt: string | null
  typing: boolean
  isMe: boolean
}

export interface GroupPendingRequest {
  id: string
  userId: string
  name: string
  email: string | null
  avatarUrl: string | null
  message: string | null
  createdAt: string
}

export interface GroupInviteInfo {
  id: string
  token: string
  createdAt: string
  expiresAt: string | null
  maxUses: number | null
  uses: number
  revokedAt?: string | null
  createdById: string
  createdByName: string
  url: string
}

export interface GroupDetail {
  id: string
  name: string
  description: string | null
  avatarUrl: string | null
  createdById: string
  createdAt: string
  updatedAt: string
  maxMembers: number
  memberCount: number
  requireApproval: boolean
  isPrivate: boolean
  allowMemberInvites: boolean
  allowMemberPolls: boolean
  allowMemberEvents: boolean
  allowMemberMedia: boolean
  allowMemberPins: boolean
  allowMemberCalls: boolean
  allowMemberMessages?: boolean
  allowMemberEdit?: boolean
  disappearingSeconds: number
  myRole: 'ADMIN' | 'MEMBER'
  myLabel: string | null
  myNotifications: 'ALL' | 'MENTIONS' | 'NONE' | string
  myMutedUntil: string | null
  myLastReadAt: string | null
  isAdmin: boolean
  members: GroupMemberInfo[]
  pendingRequests: GroupPendingRequest[]
  invites: GroupInviteInfo[]
}

export interface GroupReadStateMember {
  userId: string
  lastReadAt: string | null
  lastDeliveredAt: string | null
  lastSeenAt: string | null
  typingUntil: string | null
}

export interface GroupReactionSummary {
  emoji: string
  count: number
  userIds: string[]
  reactedByMe: boolean
}

export interface GroupPollOption {
  id: string
  text: string
  votes: number
  voters: string[]
}

export interface GroupPollData {
  id: string
  question: string
  options: GroupPollOption[]
  allowsMultiple: boolean
  closesAt: string | null
  closedAt: string | null
  closed: boolean
  totalVotes: number
  myVotes: string[]
  createdById: string
  createdByName: string
}

export interface GroupEventRsvpInfo {
  userId: string
  name: string
  avatarUrl: string | null
  status: 'GOING' | 'MAYBE' | 'NOT_GOING'
  checkedIn: boolean
  checkedInAt: string | null
}

export interface GroupEventData {
  id: string
  title: string
  description: string | null
  location: string | null
  startsAt: string
  endsAt: string | null
  reminderMinutes: number
  reminderSentAt: string | null
  createdById: string
  counts: Record<string, number>
  checkedInCount: number
  myRsvp: 'GOING' | 'MAYBE' | 'NOT_GOING' | null
  myCheckedIn: boolean
  rsvps: GroupEventRsvpInfo[]
}

export interface GroupReplyPreview {
  id: string
  senderId: string
  senderName: string
  content: string
  type: string
  mediaName: string | null
  mediaMime: string | null
  isDeleted: boolean
}

export interface GroupMessage {
  id: string
  groupId: string
  senderId: string
  senderName: string
  senderRole: string
  senderAvatarUrl: string | null
  type:
    | 'TEXT'
    | 'IMAGE'
    | 'VIDEO'
    | 'AUDIO'
    | 'FILE'
    | 'GIF'
    | 'STICKER'
    | 'POLL'
    | 'EVENT'
    | 'SYSTEM'
    | 'CALL'
  content: string
  mediaUrl: string | null
  mediaMime: string | null
  mediaName: string | null
  mediaSize: number | null
  durationSec: number | null
  replyToId: string | null
  replyTo: GroupReplyPreview | null
  forwardedFrom: string | null
  mentions: string[]
  isDeleted: boolean
  editedAt: string | null
  pinnedAt: string | null
  pinnedById: string | null
  isAnnouncement: boolean
  metadata: any
  expiresAt: string | null
  createdAt: string
  updatedAt: string
  reactions: GroupReactionSummary[]
  poll: GroupPollData | null
  event: GroupEventData | null
  own: boolean
  deliveredCount: number
  readCount: number
  totalOthers: number
  delivered: boolean
  readByAll: boolean
  /** Client-only optimistic state */
  _pending?: boolean
  _failed?: boolean
}

export interface GroupNotificationItem {
  id: string
  groupId: string
  groupName: string
  groupAvatarUrl: string | null
  actorId: string | null
  actorName: string | null
  type: string
  title: string
  body: string | null
  data: any
  count: number
  readAt: string | null
  createdAt: string
  updatedAt: string
}

export interface GroupCallParticipant {
  userId: string
  name: string
  avatarUrl: string | null
  joinedAt: string
  lastSeenAt: string
}

export interface GroupCallData {
  id: string
  groupId: string
  kind: 'VOICE' | 'VIDEO' | string
  roomName: string
  roomUrl: string
  status: string
  createdAt: string
  endedAt: string | null
  createdById: string
  createdByName: string
  participants: GroupCallParticipant[]
  participantCount: number
  allParticipants?: { userId: string; name: string; joinedAt: string; leftAt: string | null }[]
}

export interface GroupMediaItem {
  id: string
  type: string
  content: string
  mediaUrl: string | null
  mediaName: string | null
  mediaMime: string | null
  mediaSize: number | null
  durationSec: number | null
  senderId: string
  senderName: string
  createdAt: string
}

export interface GroupEventListItem {
  id: string
  messageId: string | null
  groupId: string
  title: string
  description: string | null
  location: string | null
  startsAt: string
  endsAt: string | null
  reminderMinutes: number
  reminderSentAt: string | null
  createdById: string
  counts: Record<string, number>
  checkedInCount: number
  myRsvp: 'GOING' | 'MAYBE' | 'NOT_GOING' | null
  myCheckedIn: boolean
  rsvps: GroupEventRsvpInfo[]
}

export interface GroupUserSearchResult {
  id: string
  fullName: string | null
  email: string | null
  avatarUrl: string | null
  role?: string
}

export interface GroupChatUser {
  id: string
  fullName?: string | null
  email?: string | null
  avatarUrl?: string | null
  role?: string
}
