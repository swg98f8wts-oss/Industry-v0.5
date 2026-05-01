/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")

const roomModalPath = path.join(__dirname, "..", "components", "events", "event-room-modal.tsx")
const controlsPath = path.join(__dirname, "..", "components", "events", "event-controls.tsx")
const liveKitRoomPath = path.join(__dirname, "..", "components", "events", "livekit-room.tsx")
const roomModalSource = fs.readFileSync(roomModalPath, "utf8")
const controlsSource = fs.readFileSync(controlsPath, "utf8")
const liveKitRoomSource = fs.readFileSync(liveKitRoomPath, "utf8")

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
