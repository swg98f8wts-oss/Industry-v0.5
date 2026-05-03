import crypto from 'node:crypto'

import { readFirstEnv } from '@/lib/server/env'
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

const tokenTtlSeconds = 2 * 60 * 60

function readZegoAppId() {
  const value = readFirstEnv(['ZEGO_APP_ID', 'ZEGOCLOUD_APP_ID'])
  if (!value) {
    return undefined
  }

  const parsed = Number.parseInt(value, 10)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid ZEGOCLOUD AppID: ${value}`)
  }

  return parsed
}

function readZegoServerSecret() {
  return readFirstEnv(['ZEGO_SERVER_SECRET', 'ZEGOCLOUD_SERVER_SECRET'])
}

function readZegoServerUrl() {
  const value = readFirstEnv(['ZEGO_SERVER_URL', 'ZEGOCLOUD_SERVER_URL'])
  if (!value) {
    return ''
  }

  const servers = value.split(',').map((server) => server.trim()).filter(Boolean)
  return servers.length > 1 ? servers : servers[0] ?? ''
}

export function isZegoCloudConfigured() {
  return Boolean(readZegoAppId() && readZegoServerSecret() && readZegoServerUrl())
}

function buildZegoRoomName(eventId: string) {
  return `event-${eventId}`
}

function buildZegoStreamId(eventId: string, userId: string) {
  return `event-${eventId}-${userId}`
}

function writeUInt16BE(value: number) {
  const buffer = Buffer.alloc(2)
  buffer.writeUInt16BE(value, 0)
  return buffer
}

function writeUInt64BE(value: number) {
  const buffer = Buffer.alloc(8)
  buffer.writeBigUInt64BE(BigInt(value), 0)
  return buffer
}

function generateTokenNonce() {
  return crypto.randomInt(0, 2_147_483_647)
}

function generateTokenIv() {
  return crypto.randomBytes(8).toString('hex')
}

function generateZegoToken04(
  appId: number,
  userId: string,
  serverSecret: string,
  effectiveTimeInSeconds: number,
  payload = '',
) {
  const now = Math.floor(Date.now() / 1000)
  const expire = now + effectiveTimeInSeconds
  const tokenBody = {
    app_id: appId,
    user_id: userId,
    nonce: generateTokenNonce(),
    ctime: now,
    expire,
    payload,
  }
  const secretBuffer = Buffer.from(serverSecret, 'utf8')
  if (![16, 24, 32].includes(secretBuffer.length)) {
    throw new Error('ZEGOCLOUD ServerSecret must be 16, 24, or 32 bytes long')
  }

  const iv = Buffer.from(generateTokenIv(), 'utf8')
  const cipher = crypto.createCipheriv(`aes-${secretBuffer.length * 8}-cbc`, secretBuffer, iv)
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(tokenBody), 'utf8'),
    cipher.final(),
  ])

  const tokenBuffer = Buffer.concat([
    writeUInt64BE(expire),
    writeUInt16BE(iv.length),
    iv,
    writeUInt16BE(encrypted.length),
    encrypted,
  ])

  return `04${tokenBuffer.toString('base64')}`
}

export class ZegoCloudProvider implements RealtimeProvider {
  private readonly appId = readZegoAppId()
  private readonly serverSecret = readZegoServerSecret()
  private readonly serverUrl = readZegoServerUrl()

  private get isConfigured() {
    return Boolean(this.appId && this.serverSecret && this.serverUrl)
  }

  private buildRoomName(eventId: string) {
    return buildZegoRoomName(eventId)
  }

  async createRoom(input: CreateRealtimeRoomInput): Promise<CreateRealtimeRoomResult> {
    return {
      providerRoomId: this.buildRoomName(input.eventId),
    }
  }

  async createJoinToken(input: CreateJoinTokenInput): Promise<CreateJoinTokenResult> {
    const providerRoomId = this.buildRoomName(input.eventId)
    const streamId = buildZegoStreamId(input.eventId, input.userId)
    const canPublish = input.permissions.canPublishAudio || input.permissions.canPublishVideo

    if (!this.isConfigured || !this.appId || !this.serverSecret) {
      return {
        provider: 'zegocloud',
        token: `zegocloud-unconfigured-token:${providerRoomId}:${input.userId}`,
        providerUrl: null,
        roomId: providerRoomId,
        permissions: input.permissions,
      }
    }

    const payload = JSON.stringify({
      room_id: providerRoomId,
      privilege: {
        1: 1,
        2: canPublish ? 1 : 0,
      },
      stream_id_list: canPublish ? [streamId] : null,
    })

    return {
      provider: 'zegocloud',
      token: generateZegoToken04(this.appId, input.userId, this.serverSecret, tokenTtlSeconds, payload),
      providerUrl: null,
      appId: this.appId,
      server: this.serverUrl,
      userId: input.userId,
      userName: input.displayName,
      streamId,
      roomId: providerRoomId,
      permissions: input.permissions,
    }
  }

  async endRoom(_input: EndRealtimeRoomInput): Promise<void> {}

  async removeParticipant(_input: RemoveParticipantInput): Promise<void> {}

  async muteParticipant(_input: MuteParticipantInput): Promise<void> {}

  async disableParticipantVideo(_input: DisableParticipantVideoInput): Promise<void> {}
}
