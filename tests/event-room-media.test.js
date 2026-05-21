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
const leaveRoutePath = path.join(__dirname, "..", "app", "api", "events", "[id]", "leave", "route.ts")
const endRoutePath = path.join(__dirname, "..", "app", "api", "events", "[id]", "end", "route.ts")
const joinRoutePath = path.join(__dirname, "..", "app", "api", "events", "[id]", "join", "route.ts")
const inviteRoutePath = path.join(__dirname, "..", "app", "api", "events", "[id]", "invite", "route.ts")
const eventsTabPath = path.join(__dirname, "..", "components", "events", "events-tab.tsx")
const eventRoutePagePath = path.join(__dirname, "..", "app", "(app)", "events", "[id]", "page.tsx")
const roomModalSource = fs.readFileSync(roomModalPath, "utf8")
const controlsSource = fs.readFileSync(controlsPath, "utf8")
const liveKitRoomSource = fs.readFileSync(liveKitRoomPath, "utf8")
const liveKitProviderSource = fs.readFileSync(liveKitProviderPath, "utf8")
const cameraRouteSource = fs.readFileSync(cameraRoutePath, "utf8")
const leaveRouteSource = fs.readFileSync(leaveRoutePath, "utf8")
const endRouteSource = fs.readFileSync(endRoutePath, "utf8")
const joinRouteSource = fs.readFileSync(joinRoutePath, "utf8")
const inviteRouteSource = fs.existsSync(inviteRoutePath) ? fs.readFileSync(inviteRoutePath, "utf8") : ""
const eventsTabSource = fs.readFileSync(eventsTabPath, "utf8")
const eventRoutePageSource = fs.existsSync(eventRoutePagePath) ? fs.readFileSync(eventRoutePagePath, "utf8") : ""

test("event room disables local media controls until browser capture is available and LiveKit is connected", () => {
  assert.match(
    roomModalSource,
    /const mediaControlsDisabledReason = mediaUnavailableReason[\s\S]*"Updating call permissions\.\.\."[\s\S]*"Connecting to call controls\.\.\."/,
    "Event room should keep media controls disabled while capture is unavailable, the LiveKit controller is stale, or the controller has not connected",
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
    /paddingBottom:\s*"max\(356px, calc\(320px \+ env\(safe-area-inset-bottom\)\)\)"/,
    "The scroll content should reserve enough bottom space for the raised fixed call actions",
  )

  assert.match(
    controlsSource,
    /import \{ APP_SHELL_BOTTOM_OFFSET \} from "@\/components\/app\/shared"/,
    "EventControls should use the app shell bottom navigation offset instead of sitting on the viewport edge",
  )

  assert.match(
    controlsSource,
    /position:\s*"fixed"[\s\S]*bottom:\s*APP_SHELL_BOTTOM_OFFSET[\s\S]*zIndex:\s*540[\s\S]*boxSizing:\s*"border-box"[\s\S]*maxHeight:\s*"min\(38dvh, 220px\)"[\s\S]*overflowY:\s*"auto"/,
    "EventControls should stay reachable as a fixed, internally scrollable action bar above the app navigation",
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
    /setMicrophoneEnabled: async \(enabled\)[\s\S]*localParticipant\.setMicrophoneEnabled\(\s*enabled,/,
    "The client controller should publish/unpublish microphone tracks on demand",
  )

  assert.match(
    liveKitRoomSource,
    /setCameraEnabled: async \(enabled\)[\s\S]*localParticipant\.setCameraEnabled\(\s*enabled,/,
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

test("event room reconnects the LiveKit session when role-derived media permissions change", () => {
  assert.match(
    roomModalSource,
    /const mediaSessionKey = useMemo\(/,
    "The room should derive a stable media session key from the current role and permissions",
  )

  assert.match(
    roomModalSource,
    /mediaSessionKey=\{liveKitSessionKey\}/,
    "The LiveKit component should receive the reconnect-aware session key so role changes can force a token refresh",
  )

  assert.match(
    liveKitRoomSource,
    /mediaSessionKey[\s\S]*\}: \{[\s\S]*mediaSessionKey: string/,
    "LiveKitRoom should accept a mediaSessionKey prop",
  )

  assert.match(
    liveKitRoomSource,
    /mediaSessionKey,\s*resetMedia,/,
    "Changing mediaSessionKey should recreate the LiveKit room with a freshly minted join token",
  )
})

test("event room disables publishing while LiveKit still has stale role permissions", () => {
  assert.match(
    liveKitRoomSource,
    /mediaSessionKey: string[\s\S]*disconnect: \(\) => void/,
    "The LiveKit controller should expose the session key used to mint its current join token",
  )

  assert.match(
    liveKitRoomSource,
    /onControllerChange\(\{[\s\S]*mediaSessionKey,/,
    "LiveKitRoom should tag the exposed controller with the current media session key",
  )

  assert.match(
    roomModalSource,
    /mediaController && mediaController\.mediaSessionKey !== liveKitSessionKey[\s\S]*"Updating call permissions\.\.\."/,
    "The Event room should block local publishing until the controller token matches the current role permissions",
  )
})

test("event room reconnects LiveKit after recoverable publish failures", () => {
  assert.match(
    roomModalSource,
    /const \[mediaReconnectAttempt, setMediaReconnectAttempt\] = useState\(0\)/,
    "The Event room should keep a reconnect nonce for replacing a broken LiveKit session",
  )

  assert.match(
    roomModalSource,
    /const liveKitSessionKey = useMemo\([\s\S]*`\$\{mediaSessionKey\}:reconnect-\$\{mediaReconnectAttempt\}`/,
    "The reconnect nonce should be part of the key that drives LiveKit token refreshes",
  )

  assert.match(
    roomModalSource,
    /function isRecoverableLiveKitPublishError\(message: string\)[\s\S]*publication of local track timed out[\s\S]*Cancelled publication by calling unpublish/,
    "LiveKit publish timeout and cancelled publication errors should be treated as recoverable session failures",
  )

  assert.match(
    roomModalSource,
    /setMediaController\(null\)[\s\S]*setMediaStatus\("Reconnecting\.\.\."\)[\s\S]*setMediaReconnectAttempt\(\(attempt\) => attempt \+ 1\)/,
    "Recoverable publish failures should remove stale controls and force a fresh LiveKit connection",
  )

  assert.match(
    roomModalSource,
    /mediaSessionKey=\{liveKitSessionKey\}/,
    "LiveKitRoom should receive the reconnect-aware session key",
  )
})

test("LiveKit room serializes local publish and unpublish operations per media source", () => {
  assert.match(
    liveKitRoomSource,
    /const localMediaOperationQueues = \{\s*camera: Promise\.resolve\(\),\s*microphone: Promise\.resolve\(\),\s*\}/,
    "The LiveKit controller should keep per-source operation queues for local media",
  )

  assert.match(
    liveKitRoomSource,
    /localMediaOperationQueues\[kind\] = operation\.catch\(\(\) => \{\}\)/,
    "Local media operations should be chained even after a publish or unpublish failure",
  )

  assert.match(
    liveKitRoomSource,
    /enqueueLocalMediaOperation\("microphone", async \(\) => \{[\s\S]*localParticipant\.setMicrophoneEnabled\(\s*enabled,/,
    "Microphone toggles should run through the serialized media operation queue",
  )
})

test("LiveKit room keeps publishing controls during signal-only reconnects", () => {
  assert.match(
    liveKitRoomSource,
    /let connectionReady = false/,
    "LiveKitRoom should track whether the current signaling session is ready for local publishing",
  )

  assert.match(
    liveKitRoomSource,
    /const clearControllerForReconnect = \(\) => \{[\s\S]*connectionReady = false[\s\S]*onControllerChange\(null\)[\s\S]*"Reconnecting\.\.\."/,
    "LiveKitRoom should withdraw the media controller while the media transport is reconnecting",
  )

  assert.doesNotMatch(
    liveKitRoomSource,
    /RoomEvent\.SignalReconnecting,\s*clearControllerForReconnect/,
    "Signal-only reconnects should not withdraw the controller because LiveKit can recover them without a media reconnect",
  )

  assert.match(
    liveKitRoomSource,
    /RoomEvent\.Reconnecting,\s*clearControllerForReconnect[\s\S]*RoomEvent\.Reconnected[\s\S]*connectionReady = true[\s\S]*exposeController\(\)/,
    "LiveKit media reconnect events should disable publishing during reconnect and restore it after the room is ready",
  )

  assert.match(
    liveKitRoomSource,
    /if \(!isRoomReady\(\)\) \{[\s\S]*throw new Error\("Call controls are reconnecting\. Try again in a moment\."\)/,
    "Stale controllers should reject publish requests if LiveKit has started reconnecting",
  )
})

test("LiveKit room ignores stale disconnect events from a replaced media session", () => {
  assert.match(
    liveKitRoomSource,
    /RoomEvent\.Disconnected, \(\) => \{\s*if \(cancelled\) \{\s*return\s*\}/,
    "A replaced LiveKit room should not let its delayed disconnect event overwrite the active session status",
  )
})

test("LiveKit room subscribes explicitly and stores tracks from LiveKit event payloads", () => {
  assert.match(
    liveKitRoomSource,
    /room\.connect\(providerUrl, participantToken, \{ autoSubscribe: true \}\)/,
    "LiveKit connect should explicitly subscribe to remote media tracks",
  )

  assert.match(
    liveKitRoomSource,
    /RoomEvent\.TrackSubscribed,\s*\(track, publication, participant\) => \{/,
    "Remote tracks should be stored from the TrackSubscribed event payload instead of relying only on publication snapshots",
  )

  assert.match(
    liveKitRoomSource,
    /RoomEvent\.LocalTrackPublished,\s*\(publication, participant\) => \{/,
    "Local camera preview should be stored from the LocalTrackPublished event payload",
  )
})

test("event room exposes an explicit audio playback unlock for autoplay-blocked browsers", () => {
  assert.match(
    liveKitRoomSource,
    /startAudio: \(\) => Promise<void>/,
    "The media controller should expose startAudio so the UI can unlock playback from a user gesture",
  )

  assert.match(
    liveKitRoomSource,
    /RoomEvent\.AudioPlaybackStatusChanged/,
    "LiveKit audio playback state should be observed so blocked autoplay can be surfaced",
  )

  assert.match(
    roomModalSource,
    /onEnableAudioPlayback=\{enableAudioPlayback\}/,
    "The room status panel should receive a click handler for manually enabling audio playback",
  )
})

test("event media usage is bounded on leave without disconnecting during browser permission prompts", () => {
  assert.match(
    leaveRouteSource,
    /getRealtimeProvider\(\)\.removeParticipant\(\{[\s\S]*eventId,[\s\S]*userId: session\.userId/,
    "Leaving an Event should remove the participant from LiveKit server-side instead of only updating Supabase",
  )

  assert.doesNotMatch(
    roomModalSource,
    /document\.visibilityState/,
    "The room should not disconnect LiveKit on visibility changes because mobile permission prompts can hide the page during publish",
  )

  assert.doesNotMatch(
    roomModalSource,
    /active=\{event\.status === "live" && pageVisible\}/,
    "LiveKit should stay connected while the Event remains open instead of unpublishing during temporary browser visibility changes",
  )

  assert.match(
    liveKitRoomSource,
    /room\?\.disconnect\(true\)/,
    "Disconnecting the LiveKit room should explicitly stop local tracks",
  )
})

test("event room cleans up realtime state when closed or ended", () => {
  assert.match(
    roomModalSource,
    /const closeRoom = useCallback\(async \(\) => \{[\s\S]*fetch\(`\/api\/events\/\$\{eventId\}\/leave`[\s\S]*mediaController\?\.disconnect\(\)[\s\S]*onClose\(\)/,
    "Closing a live Event with the X button should leave server-side and disconnect local realtime media",
  )

  assert.match(
    roomModalSource,
    /await mediaController\?\.disconnect\(\)/,
    "End and delete flows should wait for local realtime disconnect before closing the Event modal",
  )
})

test("host destructive controls use a single End Event action that deletes the event after provider cleanup", () => {
  assert.doesNotMatch(
    controlsSource,
    /onDelete|Delete Event|Trash2/,
    "The Events action bar should not expose a separate Delete Event button",
  )

  assert.match(
    roomModalSource,
    /const endEvent = \(\) => \{[\s\S]*End Event\?[\s\S]*postAction\("end"[\s\S]*await disconnectMedia\(\)[\s\S]*onClose\(\)/,
    "The single End Event action should use the end endpoint, disconnect realtime media, and close the modal",
  )

  assert.doesNotMatch(
    roomModalSource,
    /const deleteEvent = \(\)/,
    "The Event room modal should not keep a second delete flow",
  )

  assert.match(
    endRouteSource,
    /getRealtimeProvider\(\)\.endRoom\(\{[\s\S]*eventId,[\s\S]*providerRoomId: event\.provider_room_id,[\s\S]*\}\)/,
    "Ending an Event should close the provider room before deleting database state",
  )

  assert.match(
    endRouteSource,
    /DELETE FROM events[\s\S]*WHERE id = \$\{eventId\}[\s\S]*AND host_id = \$\{session\.userId\}/,
    "Ending an Event should remove the event row so cascaded participants/reports stop consuming storage and polling",
  )
})

test("private Event invite links show a bottom sheet preview and only join after explicit acceptance", () => {
  assert.match(
    eventRoutePageSource,
    /export default function EventInvitePage\(\)[\s\S]*return null/,
    "The app should have an /events/[id] route that lets the shell preserve invite links",
  )

  assert.match(
    eventsTabSource,
    /inviteEventId\?: string \| null/,
    "EventsTab should accept a direct invite Event id from the app route",
  )

  assert.match(
    eventsTabSource,
    /\/api\/events\/\$\{inviteEventId\}\/invite/,
    "Invite links should fetch a lightweight Event preview instead of joining realtime immediately",
  )

  assert.match(
    eventsTabSource,
    /Вас пригласили в закрытый Event[\s\S]*Принять приглашение/,
    "The invite preview should render the requested premium-feel Russian bottom sheet copy",
  )

  assert.match(
    eventsTabSource,
    /joinEvent\(invite\.event\.id, \{ inviteToken \}\)/,
    "Accepting the invite should be the explicit moment that joins the private room",
  )

  assert.match(
    joinRouteSource,
    /const inviteToken = request\.nextUrl\.searchParams\.get\('inviteToken'\) \?\? request\.nextUrl\.searchParams\.get\('token'\)/,
    "The join endpoint should distinguish token invite joins from normal visibility-filtered joins",
  )

  assert.match(
    joinRouteSource,
    /consumeEventInviteToken\(db, eventId, session\.userId, inviteToken\)/,
    "Invite-link joins should consume a valid one-time token before loading a private Event",
  )

  assert.match(
    inviteRouteSource,
    /loadEventInvitePreviewByToken/,
    "The invite preview endpoint should require a token and load summary data without creating participants or provider tokens",
  )

  assert.doesNotMatch(
    inviteRouteSource,
    /getRealtimeProvider|createJoinToken|event_participants/,
    "Loading an invite preview must not touch realtime providers or join participants",
  )
})

test("private Event invite sheet and call actions give immediate mobile feedback", () => {
  assert.match(
    eventsTabSource,
    /createPortal\([\s\S]*<EventInviteSheetContent/,
    "The invite bottom sheet should render through a body portal so app navigation cannot cover it",
  )

  assert.match(
    eventsTabSource,
    /zIndex:\s*1000[\s\S]*padding:\s*"0 12px max\(24px, calc\(24px \+ env\(safe-area-inset-bottom\)\)\)"/,
    "The invite bottom sheet should sit above every shell layer and reserve bottom safe-area space",
  )

  assert.match(
    roomModalSource,
    /const \[optimisticHandRaised, setOptimisticHandRaised\] = useState<boolean \| null>\(null\)/,
    "The Event room should keep local optimistic hand state",
  )

  assert.match(
    roomModalSource,
    /const raiseHand = async \(\) => \{[\s\S]*setOptimisticHandRaised\(nextHandRaised\)[\s\S]*postAction\("raise-hand"/,
    "Tapping Raise hand should update the button before the API round trip finishes",
  )

  assert.match(
    controlsSource,
    /inviteCopied\?: boolean[\s\S]*controlButtonStyle\(inviteCopied \? "success" : "ghost"\)[\s\S]*<span>\{inviteCopied \? labels\.copied : labels\.invite\}<\/span>/,
    "The private invite button should turn green and relabel to Copied after copying",
  )
})

test("event media publishing uses low-bandwidth defaults for the free tier", () => {
  const mediaTrackSource = fs.readFileSync(path.join(__dirname, "..", "components", "events", "media-track.tsx"), "utf8")

  assert.match(
    liveKitRoomSource,
    /const groupCallAudioCaptureOptions = \{[\s\S]*channelCount:\s*1[\s\S]*echoCancellation:\s*\{ ideal: true \}[\s\S]*noiseSuppression:\s*\{ ideal: true \}[\s\S]*autoGainControl:\s*\{ ideal: true \}/,
    "LiveKit microphone capture should use mono group-call constraints with echo cancellation, noise suppression, and gain control",
  )

  assert.match(
    liveKitRoomSource,
    /const lowBandwidthPublishDefaults = \{[\s\S]*dtx:\s*true[\s\S]*red:\s*true[\s\S]*simulcast:\s*false[\s\S]*publishDefaults: lowBandwidthPublishDefaults/,
    "LiveKit room publish defaults should favor low-bandwidth audio/video",
  )

  assert.match(
    liveKitRoomSource,
    /const lowBandwidthVideoCaptureOptions = \{[\s\S]*width:\s*640[\s\S]*height:\s*360[\s\S]*frameRate:\s*24[\s\S]*setCameraEnabled\(\s*enabled,\s*lowBandwidthVideoCaptureOptions/,
    "Camera publishing should cap default capture resolution and frame rate",
  )

  assert.match(
    mediaTrackSource,
    /<audio[\s\S]*muted=\{mediaTrack\.isLocal\}/,
    "Audio elements should defensively mute local tracks so local microphone preview can never feed back through speakers",
  )
})
