import type {
  EventRole,
  EventType,
  ParticipantPermissions,
} from '@/lib/events/types'

export type {
  ParticipantPermissions,
} from '@/lib/events/types'

export type CreateRealtimeRoomInput = {
  eventId: string
  eventType: EventType
  title: string
}

export type CreateRealtimeRoomResult = {
  providerRoomId: string
}

export type CreateJoinTokenInput = {
  eventId: string
  providerRoomId: string
  userId: string
  displayName: string
  role: EventRole
  eventType: EventType
  permissions: ParticipantPermissions
}

export type CreateJoinTokenResult = {
  token: string
  providerUrl?: string | null
  roomId: string
  permissions: ParticipantPermissions
}

export type EndRealtimeRoomInput = {
  eventId: string
  providerRoomId: string | null
}

export type RemoveParticipantInput = {
  eventId: string
  providerRoomId: string | null
  userId: string
}

export type MuteParticipantInput = {
  eventId: string
  providerRoomId: string | null
  userId: string
}

export type DisableParticipantVideoInput = {
  eventId: string
  providerRoomId: string | null
  userId: string
}

export interface RealtimeProvider {
  createRoom(input: CreateRealtimeRoomInput): Promise<CreateRealtimeRoomResult>
  createJoinToken(input: CreateJoinTokenInput): Promise<CreateJoinTokenResult>
  endRoom(input: EndRealtimeRoomInput): Promise<void>
  removeParticipant(input: RemoveParticipantInput): Promise<void>
  muteParticipant(input: MuteParticipantInput): Promise<void>
  disableParticipantVideo(input: DisableParticipantVideoInput): Promise<void>
}
