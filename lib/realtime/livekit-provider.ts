import { AccessToken, RoomServiceClient, TrackSource, TrackType } from 'livekit-server-sdk'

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
  private roomServiceClient: RoomServiceClient | null = null

  private get isConfigured() {
    return Boolean(this.apiKey && this.apiSecret && this.livekitUrl)
  }

  private get clientUrl() {
    if (!this.livekitUrl) {
      return null
    }

    if (this.livekitUrl.startsWith('https://')) {
      return this.livekitUrl.replace(/^https:\/\//, 'wss://')
    }

    if (this.livekitUrl.startsWith('http://')) {
      return this.livekitUrl.replace(/^http:\/\//, 'ws://')
    }

    return this.livekitUrl
  }

  private get serviceUrl() {
    if (!this.livekitUrl) {
      return null
    }

    if (this.livekitUrl.startsWith('wss://')) {
      return this.livekitUrl.replace(/^wss:\/\//, 'https://')
    }

    if (this.livekitUrl.startsWith('ws://')) {
      return this.livekitUrl.replace(/^ws:\/\//, 'http://')
    }

    return this.livekitUrl
  }

  private getRoomServiceClient() {
    if (!this.isConfigured || !this.serviceUrl) {
      return null
    }

    if (!this.roomServiceClient) {
      this.roomServiceClient = new RoomServiceClient(this.serviceUrl, this.apiKey, this.apiSecret)
    }

    return this.roomServiceClient
  }

  private buildRoomName(eventId: string) {
    return `event-${eventId}`
  }

  private getRoomNames(eventId: string, providerRoomId: string | null | undefined) {
    return [...new Set([this.buildRoomName(eventId), providerRoomId].filter(Boolean) as string[])]
  }

  async createRoom(input: CreateRealtimeRoomInput): Promise<CreateRealtimeRoomResult> {
    const providerRoomId = this.buildRoomName(input.eventId)
    return { providerRoomId }
  }

  async createJoinToken(input: CreateJoinTokenInput): Promise<CreateJoinTokenResult> {
    if (!this.isConfigured) {
      return {
        provider: 'livekit',
        token: `livekit-unconfigured-token:${input.providerRoomId}:${input.userId}`,
        providerUrl: null,
        roomId: input.providerRoomId,
        permissions: input.permissions,
      }
    }

    const providerRoomId = this.buildRoomName(input.eventId)
    const canPublishSources = [
      input.permissions.canPublishAudio ? TrackSource.MICROPHONE : null,
      input.permissions.canPublishVideo ? TrackSource.CAMERA : null,
    ].filter((source): source is TrackSource => source !== null)

    const accessToken = new AccessToken(this.apiKey, this.apiSecret, {
      identity: input.userId,
      name: input.displayName,
      ttl: '2h',
      metadata: JSON.stringify({
        eventId: input.eventId,
        role: input.role,
        eventType: input.eventType,
      }),
    })
    accessToken.addGrant({
      roomJoin: true,
      room: providerRoomId,
      canPublish: canPublishSources.length > 0,
      canPublishSources,
      canSubscribe: input.permissions.canSubscribe,
      canPublishData: input.permissions.canPublishData,
    })

    return {
      provider: 'livekit',
      token: await accessToken.toJwt(),
      providerUrl: this.clientUrl,
      roomId: providerRoomId,
      permissions: input.permissions,
    }
  }

  async endRoom(input: EndRealtimeRoomInput): Promise<void> {
    for (const roomName of this.getRoomNames(input.eventId, input.providerRoomId)) {
      await this.getRoomServiceClient()?.deleteRoom(roomName).catch(() => {})
    }
  }

  async removeParticipant(input: RemoveParticipantInput): Promise<void> {
    for (const roomName of this.getRoomNames(input.eventId, input.providerRoomId)) {
      await this.getRoomServiceClient()?.removeParticipant(roomName, input.userId).catch(() => {})
    }
  }

  async muteParticipant(input: MuteParticipantInput): Promise<void> {
    for (const roomName of this.getRoomNames(input.eventId, input.providerRoomId)) {
      const participant = await this.getRoomServiceClient()?.getParticipant(roomName, input.userId).catch(() => null)
      for (const track of participant?.tracks ?? []) {
        if (track.sid && (track.type === TrackType.AUDIO || track.source === TrackSource.MICROPHONE)) {
          await this.getRoomServiceClient()?.mutePublishedTrack(roomName, input.userId, track.sid, true).catch(() => {})
        }
      }
    }
  }

  async disableParticipantVideo(input: DisableParticipantVideoInput): Promise<void> {
    for (const roomName of this.getRoomNames(input.eventId, input.providerRoomId)) {
      const participant = await this.getRoomServiceClient()?.getParticipant(roomName, input.userId).catch(() => null)
      for (const track of participant?.tracks ?? []) {
        if (track.sid && (track.type === TrackType.VIDEO || track.source === TrackSource.CAMERA)) {
          await this.getRoomServiceClient()?.mutePublishedTrack(roomName, input.userId, track.sid, true).catch(() => {})
        }
      }
    }
  }
}
