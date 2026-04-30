import { resolveProvider } from '@/lib/server/env'
import { LiveKitProvider } from '@/lib/realtime/livekit-provider'
import { MockRealtimeProvider } from '@/lib/realtime/mock-provider'
import type { RealtimeProvider } from '@/lib/realtime/types'

export type { RealtimeProvider } from '@/lib/realtime/types'

let provider: RealtimeProvider | null = null

export function getRealtimeProvider(): RealtimeProvider {
  if (provider) {
    return provider
  }

  const providerName = resolveProvider('REALTIME_PROVIDER', ['mock', 'livekit'] as const, 'mock')

  provider = providerName === 'livekit'
    ? new LiveKitProvider()
    : new MockRealtimeProvider()

  return provider
}
