/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")

const roomModalPath = path.join(__dirname, "..", "components", "events", "event-room-modal.tsx")
const controlsPath = path.join(__dirname, "..", "components", "events", "event-controls.tsx")
const liveKitRoomPath = path.join(__dirname, "..", "components", "events", "livekit-room.tsx")
const liveKitProviderPath = path.join(__dirname, "..", "lib", "realtime", "livekit-provider.ts")
const cameraRoutePath = path.join(__dirname, "..", "app", "api", "events", "[id]", "camera", "route.ts")
const roomModalSource = fs.readFileSync(roomModalPath, "utf8")
const controlsSource = fs.readFileSync(controlsPath, "utf8")
const liveKitRoomSource = fs.readFileSync(liveKitRoomPath, "utf8")
const liveKitProviderSource = fs.readFileSync(liveKitProviderPath, "utf8")
const cameraRouteSource = fs.readFileSync(cameraRoutePath, "utf8")

test("event room disables local media controls until browser capture is available and LiveKit is connected", () => {
  assert.match(
    roomModalSource,
    /const mediaControlsDisabledReason = mediaUnavailableReason \?\? \(!mediaController && event\?\.status === "live" \? "Connecting to call controls\.\.\." : null\)/,
    "Event room should keep media controls disabled while capture is unavailable or the LiveKit controller has not connected",
  )

  assert.match(
    roomModalSource,
    /mediaControlsDisabled=\{Boolean\(mediaControlsDisabledReason\)\}/,
    "EventControls should receive an explicit disabled flag from the room",
  )

  assert.match(
    controlsSource,
    /disabled=\{pendingAction === "mute" \|\| mediaControlsDisabled\}/,
    "The Unmute button should be disabled when local media controls are unavailable",
  )
})

test("event room does not sync unmute or camera state to the database without a LiveKit controller", () => {
  assert.match(
    roomModalSource,
    /if \(!mediaController\) \{\s*setError\("Call controls are still connecting\. Try again in a moment\."\)\s*return\s*\}/,
    "Local media toggles should stop before mutating event state if LiveKit has not exposed a controller",
  )
})

test("event room always shows call and microphone status", () => {
  assert.match(
    roomModalSource,
    /<CallStatusPanel[\s\S]*mediaStatus=\{mediaStatus\}[\s\S]*currentParticipant=\{currentParticipant\}/,
    "The room should render a persistent call status panel with local microphone state",
  )
})

test("LiveKit room checks secure context and getUserMedia before publishing local media", () => {
  assert.match(
    liveKitRoomSource,
    /window\.isSecureContext/,
    "LiveKit media setup should explicitly require a secure context before enabling capture",
  )

  assert.match(
    liveKitRoomSource,
    /navigator\.mediaDevices\?\.getUserMedia/,
    "LiveKit media setup should explicitly require the MediaDevices getUserMedia API",
  )
})

test("event room waits for an explicit user action before publishing local microphone or camera", () => {
  assert.doesNotMatch(
    liveKitRoomSource,
    /permissions\?\.canPublishAudio[\s\S]{0,260}setMicrophoneEnabled\(true\)/,
    "Joining a room should not auto-publish the microphone; the user should press Unmute first",
  )

  assert.doesNotMatch(
    liveKitRoomSource,
    /permissions\?\.canPublishVideo[\s\S]{0,260}setCameraEnabled\(true\)/,
    "Joining a video room should not auto-publish the camera; the user should press Start video first",
  )
})

test("event room keeps call actions reachable above mobile navigation bars", () => {
  assert.match(
    roomModalSource,
    /overflow:\s*"hidden"/,
    "The Event room shell should own scrolling instead of letting controls drift under mobile navigation",
  )

  assert.match(
    roomModalSource,
    /paddingBottom:\s*"max\(128px, calc\(96px \+ env\(safe-area-inset-bottom\)\)\)"/,
    "The scroll content should reserve enough bottom space for the sticky call actions",
  )

  assert.match(
    controlsSource,
    /position:\s*"sticky"[\s\S]*bottom:\s*0/,
    "EventControls should stay reachable as a sticky action bar inside the room",
  )
})

test("event media wiring keeps audio and video paths functional by code", () => {
  assert.match(
    liveKitProviderSource,
    /canPublishSources = \[[\s\S]*TrackSource\.MICROPHONE[\s\S]*TrackSource\.CAMERA/,
    "LiveKit tokens should allow microphone for audio speakers and camera for video speakers",
  )

  assert.match(
    liveKitRoomSource,
    /setMicrophoneEnabled: async \(enabled\)[\s\S]*localParticipant\.setMicrophoneEnabled\(enabled\)/,
    "The client controller should publish/unpublish microphone tracks on demand",
  )

  assert.match(
    liveKitRoomSource,
    /setCameraEnabled: async \(enabled\)[\s\S]*localParticipant\.setCameraEnabled\(enabled\)/,
    "The client controller should publish/unpublish camera tracks on demand",
  )

  assert.match(
    roomModalSource,
    /event\.event_type === "video"[\s\S]*<VideoGrid speakers=\{speakers\} videoTracks=\{videoTracks\}/,
    "Video Events should render the LiveKit-backed video grid",
  )

  assert.match(
    cameraRouteSource,
    /event\.event_type !== 'video'[\s\S]*Camera is not available for audio events/,
    "Audio Events should keep camera publishing disabled at the API boundary",
  )
})
