import type {
  CreateJoinTokenInput,
  CreateJoinTokenResult,
  CreateRealtimeRoomInput,
  CreateRealtimeRoomResult,
  DisableParticipantVideoInput,
  EndRealtimeRoomInput,
  MuteParticipantInput,
  RealtimeProvider,
  RemoveParticipantInput,
} from '@/lib/realtime/types'

function buildMockRoomId(input: CreateRealtimeRoomInput) {
  return `mock-${input.eventType}-${input.eventId}`
}

export class MockRealtimeProvider implements RealtimeProvider {
  async createRoom(input: CreateRealtimeRoomInput): Promise<CreateRealtimeRoomResult> {
    return {
      providerRoomId: buildMockRoomId(input),
    }
  }

  async createJoinToken(input: CreateJoinTokenInput): Promise<CreateJoinTokenResult> {
    return {
      provider: 'mock',
      token: `mock-token:${input.providerRoomId}:${input.userId}:${Date.now()}`,
      providerUrl: null,
      roomId: input.providerRoomId,
      permissions: input.permissions,
    }
  }

  async endRoom(_input: EndRealtimeRoomInput): Promise<void> {}

  async removeParticipant(_input: RemoveParticipantInput): Promise<void> {}

  async muteParticipant(_input: MuteParticipantInput): Promise<void> {}

  async disableParticipantVideo(_input: DisableParticipantVideoInput): Promise<void> {}
}
