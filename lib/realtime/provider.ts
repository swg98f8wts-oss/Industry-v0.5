import { readEnv, resolveProvider } from '@/lib/server/env'
import { LiveKitProvider } from '@/lib/realtime/livekit-provider'
import { MockRealtimeProvider } from '@/lib/realtime/mock-provider'
import { ZegoCloudProvider } from '@/lib/realtime/zegocloud-provider'
import { isZegoCloudConfigured } from '@/lib/realtime/zegocloud-provider'
import type { RealtimeProvider } from '@/lib/realtime/types'

export type { RealtimeProvider } from '@/lib/realtime/types'

let provider: RealtimeProvider | null = null

function isLiveKitConfigured() {
  return Boolean(readEnv('LIVEKIT_URL') && readEnv('LIVEKIT_API_KEY') && readEnv('LIVEKIT_API_SECRET'))
}

export function getRealtimeProvider(): RealtimeProvider {
  if (provider) {
    return provider
  }

  const providerName = readEnv('REALTIME_PROVIDER')
    ? resolveProvider('REALTIME_PROVIDER', ['mock', 'livekit', 'zegocloud'] as const, 'mock')
    : isZegoCloudConfigured()
      ? 'zegocloud'
      : isLiveKitConfigured()
        ? 'livekit'
        : 'mock'

  provider = providerName === 'zegocloud'
    ? new ZegoCloudProvider()
    : providerName === 'livekit'
      ? new LiveKitProvider()
      : new MockRealtimeProvider()

  return provider
}
