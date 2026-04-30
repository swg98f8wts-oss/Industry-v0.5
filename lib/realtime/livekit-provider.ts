import { readEnv } from '@/lib/server/env'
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

export class LiveKitProvider implements RealtimeProvider {
  private readonly apiKey = readEnv('LIVEKIT_API_KEY')
  private readonly apiSecret = readEnv('LIVEKIT_API_SECRET')
  private readonly livekitUrl = readEnv('LIVEKIT_URL')

  private get isConfigured() {
    return Boolean(this.apiKey && this.apiSecret && this.livekitUrl)
  }

  async createRoom(input: CreateRealtimeRoomInput): Promise<CreateRealtimeRoomResult> {
    // TODO(LiveKit): use LIVEKIT_API_KEY, LIVEKIT_API_SECRET, and LIVEKIT_URL to create
    // a real room. Keep eventType on the room metadata so audio and video rooms can
    // enforce different publish policies in the provider layer.
    if (!this.isConfigured) {
      return { providerRoomId: `livekit-unconfigured-${input.eventType}-${input.eventId}` }
    }

    return { providerRoomId: `livekit-${input.eventType}-${input.eventId}` }
  }

  async createJoinToken(input: CreateJoinTokenInput): Promise<CreateJoinTokenResult> {
    // TODO(LiveKit): generate an AccessToken with VideoGrant for input.providerRoomId.
    // Permissions must come from input.permissions only:
    // - listener: subscribe-only, no audio/video/data publishing.
    // - speaker: publish audio; publish video only for video events.
    // - host: publish audio; publish video only for video events.
    // Never expose LIVEKIT_API_SECRET to the frontend.
    return {
      token: this.isConfigured
        ? `livekit-token-skeleton:${input.providerRoomId}:${input.userId}`
        : `livekit-unconfigured-token:${input.providerRoomId}:${input.userId}`,
      providerUrl: this.livekitUrl ?? null,
      roomId: input.providerRoomId,
      permissions: input.permissions,
    }
  }

  async endRoom(_input: EndRealtimeRoomInput): Promise<void> {
    // TODO(LiveKit): delete or close the LiveKit room by providerRoomId.
  }

  async removeParticipant(_input: RemoveParticipantInput): Promise<void> {
    // TODO(LiveKit): remove a participant from the room by identity.
  }

  async muteParticipant(_input: MuteParticipantInput): Promise<void> {
    // TODO(LiveKit): mute participant audio tracks from the server side.
  }

  async disableParticipantVideo(_input: DisableParticipantVideoInput): Promise<void> {
    // TODO(LiveKit): disable participant camera/video tracks from the server side.
  }
}
