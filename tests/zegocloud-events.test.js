/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const test = require("node:test")

const root = path.join(__dirname, "..")
const readSource = (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8")

test("Events prefer ZEGOCLOUD when ZEGO env is configured", () => {
  const providerSource = readSource("lib/realtime/provider.ts")

  assert.match(
    providerSource,
    /import \{ ZegoCloudProvider \} from ['"]@\/lib\/realtime\/zegocloud-provider['"]/,
    "The realtime provider selector should know about the ZEGOCLOUD provider",
  )

  assert.match(
    providerSource,
    /resolveProvider\('REALTIME_PROVIDER', \['mock', 'livekit', 'zegocloud'\] as const, 'mock'\)/,
    "REALTIME_PROVIDER should allow selecting ZEGOCLOUD explicitly",
  )

  assert.match(
    providerSource,
    /isZegoCloudConfigured\(\)[\s\S]*\? 'zegocloud'[\s\S]*isLiveKitConfigured\(\)[\s\S]*\? 'livekit'/,
    "When no provider is explicitly selected, configured ZEGOCLOUD should be preferred over LiveKit for Events",
  )

  assert.match(
    providerSource,
    /providerName === 'zegocloud'[\s\S]*new ZegoCloudProvider\(\)/,
    "The provider selector should instantiate ZEGOCLOUD when it wins selection",
  )
})

test("ZEGOCLOUD provider returns token04 room config for Events", () => {
  const zegoProviderSource = readSource("lib/realtime/zegocloud-provider.ts")
  const realtimeTypesSource = readSource("lib/realtime/types.ts")

  assert.match(
    realtimeTypesSource,
    /export type RealtimeProviderName = 'mock' \| 'livekit' \| 'zegocloud'/,
    "Join tokens should identify which realtime provider the browser must load",
  )

  assert.match(
    zegoProviderSource,
    /readFirstEnv\(\['ZEGO_APP_ID', 'ZEGOCLOUD_APP_ID'\]\)/,
    "ZEGOCLOUD AppID should be configurable with ZEGO_* or ZEGOCLOUD_* env names",
  )

  assert.match(
    zegoProviderSource,
    /isZegoCloudConfigured\(\)[\s\S]*readZegoAppId\(\)[\s\S]*readZegoServerSecret\(\)[\s\S]*readZegoServerUrl\(\)/,
    "ZEGOCLOUD should only become the default Events provider when AppID, ServerSecret, and Server URL are configured",
  )

  assert.match(
    zegoProviderSource,
    /function generateZegoToken04\([\s\S]*crypto\.createCipheriv\(`aes-\$\{secretBuffer\.length \* 8\}-cbc`/,
    "ZEGOCLOUD tokens should be generated server-side using token04 AES-CBC format",
  )

  assert.match(
    zegoProviderSource,
    /room_id: providerRoomId[\s\S]*privilege: \{[\s\S]*1: 1,[\s\S]*2: canPublish \? 1 : 0/,
    "The token payload should bind users to the Event room and speaker publish permission",
  )

  assert.match(
    zegoProviderSource,
    /provider: 'zegocloud'[\s\S]*appId: this\.appId[\s\S]*server: this\.serverUrl[\s\S]*streamId/,
    "Join token responses should include the browser ZEGOCLOUD config and a deterministic stream id",
  )
})

test("Event media UI switches between LiveKit and ZEGOCLOUD providers", () => {
  const modalSource = readSource("components/events/event-room-modal.tsx")
  const mediaRoomSource = readSource("components/events/event-media-room.tsx")
  const zegoRoomSource = readSource("components/events/zegocloud-room.tsx")

  assert.match(
    modalSource,
    /import EventMediaRoom from "@\/components\/events\/event-media-room"/,
    "The Event modal should render through the generic provider-aware media room",
  )

  assert.doesNotMatch(
    modalSource,
    /<LiveKitRoom/,
    "The Event modal should not hard-code LiveKit as the only client media provider",
  )

  assert.match(
    mediaRoomSource,
    /fetch\(`\/api\/events\/\$\{eventId\}\/join`[\s\S]*token\.provider === "zegocloud"[\s\S]*<ZegoCloudRoom/,
    "The generic media room should fetch the join token and mount ZEGOCLOUD for ZEGOCLOUD tokens",
  )

  assert.match(
    mediaRoomSource,
    /token\.provider === "livekit"[\s\S]*<LiveKitRoom/,
    "The generic media room should keep LiveKit as a supported fallback provider",
  )

  assert.match(
    zegoRoomSource,
    /import\("zego-express-engine-webrtc"\)[\s\S]*new ZegoExpressEngine\(joinToken\.appId, joinToken\.server/,
    "The ZEGOCLOUD room should load the official Web SDK and initialize it from the server join token",
  )

  assert.match(
    zegoRoomSource,
    /loginRoom\(\s*joinToken\.roomId,\s*joinToken\.token,[\s\S]*userUpdate: true/,
    "ZEGOCLOUD should login to the Event room with token auth and stream/user callbacks enabled",
  )

  assert.match(
    zegoRoomSource,
    /roomStreamUpdate/,
    "The ZEGOCLOUD room should listen for room stream updates",
  )

  assert.match(
    zegoRoomSource,
    /startPlayingStream/,
    "Remote ZEGOCLOUD streams should be subscribed from room stream updates",
  )

  assert.match(
    zegoRoomSource,
    /stopPlayingStream/,
    "Removed ZEGOCLOUD streams should be unsubscribed from room stream updates",
  )

  assert.match(
    zegoRoomSource,
    /setMicrophoneEnabled[\s\S]*setCameraEnabled/,
    "Local Event controls should expose both ZEGOCLOUD microphone and camera publishing",
  )

  assert.match(
    zegoRoomSource,
    /createZegoStream[\s\S]*startPublishingStream/,
    "Local Event controls should publish ZEGOCLOUD microphone and camera streams through the controller",
  )
})

test("ZEGOCLOUD room cleanup is idempotent for close and delete actions", () => {
  const zegoRoomSource = readSource("components/events/zegocloud-room.tsx")

  assert.match(
    zegoRoomSource,
    /function safeZegoCleanup\([\s\S]*try \{[\s\S]*catch/,
    "ZEGOCLOUD SDK cleanup calls should be guarded so SDK teardown exceptions do not crash React",
  )

  assert.match(
    zegoRoomSource,
    /let zegoSessionClosed = false[\s\S]*const closeZegoSession = \(\) => \{[\s\S]*if \(zegoSessionClosed\) \{[\s\S]*return[\s\S]*zegoSessionClosed = true/,
    "ZEGOCLOUD room teardown should be idempotent because Delete Event can call disconnect before component cleanup",
  )

  assert.match(
    zegoRoomSource,
    /disconnect: \(\) => \{[\s\S]*closeZegoSession\(\)[\s\S]*resetMedia\(\)/,
    "The exposed disconnect controller should use the shared idempotent cleanup",
  )

  assert.match(
    zegoRoomSource,
    /return \(\) => \{[\s\S]*closeZegoSession\(\)[\s\S]*resetMedia\(\)/,
    "React effect cleanup should use the same idempotent cleanup when the modal is closed",
  )
})

test("ZEGOCLOUD Events capture microphone audio like a group call", () => {
  const zegoRoomSource = readSource("components/events/zegocloud-room.tsx")

  assert.match(
    zegoRoomSource,
    /const zegoAudioCaptureOptions = \{[\s\S]*channelCount:\s*1[\s\S]*AEC:\s*true[\s\S]*ANS:\s*true[\s\S]*AGC:\s*true/,
    "ZEGOCLOUD microphone capture should force mono audio with echo cancellation, noise suppression, and gain control",
  )

  assert.match(
    zegoRoomSource,
    /applyGroupCallAudioConstraints[\s\S]*echoCancellation:\s*\{ ideal: true \}[\s\S]*noiseSuppression:\s*\{ ideal: true \}[\s\S]*autoGainControl:\s*\{ ideal: true \}/,
    "Captured ZEGOCLOUD microphone tracks should also receive browser-level group-call constraints",
  )

  assert.match(
    zegoRoomSource,
    /enableZegoDenoise[\s\S]*setAiDenoiseMode\?\.[\s\S]*enableAiDenoise\?\./,
    "When the loaded ZEGOCLOUD SDK supports AI denoise, Events should enable it without making the call depend on it",
  )
})
