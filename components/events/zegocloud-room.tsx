"use client"

import { useEffect, useMemo, useRef, useState } from "react"

import type { EventMediaController } from "@/components/events/livekit-room"
import { EventAudioTrack, buildMediaStreamTrack, type EventMediaTrack } from "@/components/events/media-track"
import type { CreateJoinTokenResult } from "@/lib/realtime/types"

type ZegoJoinToken = CreateJoinTokenResult

type ZegoUser = {
  userID: string
  userName?: string
}

type ZegoStreamInfo = {
  streamID: string
  user?: ZegoUser
}

type ZegoLocalStreamLike = {
  stream?: MediaStream | null
  getTracks?: () => MediaStreamTrack[]
  getAudioTracks?: () => MediaStreamTrack[]
  getVideoTracks?: () => MediaStreamTrack[]
}

type ZegoPublisherState = {
  streamID: string
  state: "PUBLISHING" | "NO_PUBLISH" | "PUBLISH_REQUESTING"
  errorCode: number
  extendedData?: string
}

type ZegoExpressEngineInstance = {
  on: (event: string, callback: (...args: any[]) => void) => boolean
  off: (event: string, callback?: (...args: any[]) => void) => boolean
  loginRoom: (roomId: string, token: string, user: ZegoUser, config?: { userUpdate?: boolean }) => Promise<boolean>
  logoutRoom: (roomId?: string) => void
  createZegoStream: (options?: Record<string, unknown>) => Promise<ZegoLocalStreamLike>
  destroyStream: (stream: MediaStream | ZegoLocalStreamLike) => void
  startPublishingStream: (
    streamId: string,
    localStream: MediaStream | ZegoLocalStreamLike,
    publishOption?: { roomID?: string },
  ) => boolean
  stopPublishingStream: (streamId: string) => boolean
  startPlayingStream: (streamId: string, playOption?: { roomID?: string }) => Promise<MediaStream>
  stopPlayingStream: (streamId: string) => void
  enableAiDenoise?: (localStream: MediaStream | ZegoLocalStreamLike, enable: boolean) => Promise<unknown>
  setAiDenoiseMode?: (localStream: MediaStream | ZegoLocalStreamLike, mode: 0 | 1 | 2) => Promise<unknown>
  destroyEngine: () => void
}

type ZegoExpressEngineConstructor = new (
  appId: number,
  server: string | string[],
  options?: { scenario: number },
) => ZegoExpressEngineInstance

type ZegoCloudRoomProps = {
  joinToken: ZegoJoinToken
  mediaSessionKey: string
  active: boolean
  onControllerChange: (controller: EventMediaController | null) => void
  onError: (message: string | null) => void
  onStatusChange: (status: string | null) => void
  onAudioPlaybackBlockedChange: (blocked: boolean) => void
  onVideoTracksChange: (tracks: Map<string, EventMediaTrack>) => void
}

const zegoAudioCaptureOptions = {
  channelCount: 1,
  AEC: true,
  ANS: true,
  AGC: true,
}

const zegoVideoCaptureOptions = {
  width: 640,
  height: 360,
  frameRate: 24,
  quality: 2,
}

function getMediaUnavailableMessage(kind: "microphone" | "camera") {
  if (typeof window !== "undefined" && !window.isSecureContext) {
    return `${kind === "microphone" ? "Microphone" : "Camera"} requires HTTPS or localhost. Open this page over https or use localhost on this device.`
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    return `${kind === "microphone" ? "Microphone" : "Camera"} access is not available in this browser. Try Chrome/Safari with HTTPS enabled.`
  }

  return null
}

function assertMediaAvailable(kind: "microphone" | "camera") {
  const message = getMediaUnavailableMessage(kind)
  if (message) {
    throw new Error(message)
  }
}

function getLocalMediaStream(localStream: ZegoLocalStreamLike) {
  if (localStream.stream) {
    return localStream.stream
  }

  const tracks = localStream.getTracks?.() ?? [
    ...(localStream.getAudioTracks?.() ?? []),
    ...(localStream.getVideoTracks?.() ?? []),
  ]

  return new MediaStream(tracks)
}

async function applyGroupCallAudioConstraints(localStream: ZegoLocalStreamLike) {
  const stream = getLocalMediaStream(localStream)
  await Promise.all(
    stream.getAudioTracks().map((track) =>
      track.applyConstraints({
        channelCount: { ideal: 1 },
        echoCancellation: { ideal: true },
        noiseSuppression: { ideal: true },
        autoGainControl: { ideal: true },
      }).catch(() => {
        // Some browsers expose the SDK track but reject post-capture constraints.
      }),
    ),
  )
}

async function enableZegoDenoise(engine: ZegoExpressEngineInstance, localStream: ZegoLocalStreamLike) {
  await engine.setAiDenoiseMode?.(localStream, 1).catch(() => {})
  await engine.enableAiDenoise?.(localStream, true).catch(() => {})
}

function getZegoPublishError(result: ZegoPublisherState) {
  const suffix = result.extendedData ? `: ${result.extendedData}` : ""
  return `ZEGOCLOUD publish failed (${result.errorCode})${suffix}`
}

function safeZegoCleanup(cleanup: () => void) {
  try {
    cleanup()
  } catch (cleanupError) {
    console.warn("ZEGOCLOUD cleanup failed:", cleanupError)
  }
}

function waitForPublishingState(engine: ZegoExpressEngineInstance, streamId: string) {
  let timeoutId: ReturnType<typeof setTimeout> | null = null
  let cleanupPublisherStateUpdate = () => {}

  const promise = new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      if (timeoutId) {
        clearTimeout(timeoutId)
      }
      engine.off("publisherStateUpdate", handlePublisherStateUpdate)
    }
    cleanupPublisherStateUpdate = cleanup

    const handlePublisherStateUpdate = (result: ZegoPublisherState) => {
      if (result.streamID !== streamId) {
        return
      }

      if (result.state === "PUBLISHING") {
        cleanup()
        resolve()
        return
      }

      if (result.state === "NO_PUBLISH" && result.errorCode !== 0) {
        cleanup()
        reject(new Error(getZegoPublishError(result)))
      }
    }

    timeoutId = setTimeout(() => {
      cleanup()
      reject(new Error("ZEGOCLOUD publish timed out. Try again in a moment."))
    }, 12_000)

    engine.on("publisherStateUpdate", handlePublisherStateUpdate)
  })

  return {
    cancel: cleanupPublisherStateUpdate,
    promise,
  }
}

export default function ZegoCloudRoom({
  joinToken,
  mediaSessionKey,
  active,
  onControllerChange,
  onError,
  onStatusChange,
  onAudioPlaybackBlockedChange,
  onVideoTracksChange,
}: ZegoCloudRoomProps) {
  const [audioTracks, setAudioTracks] = useState<EventMediaTrack[]>([])
  const callbackRefs = useRef({
    onControllerChange,
    onError,
    onStatusChange,
    onAudioPlaybackBlockedChange,
    onVideoTracksChange,
  })

  useEffect(() => {
    callbackRefs.current = {
      onControllerChange,
      onError,
      onStatusChange,
      onAudioPlaybackBlockedChange,
      onVideoTracksChange,
    }
  }, [onControllerChange, onError, onStatusChange, onAudioPlaybackBlockedChange, onVideoTracksChange])

  const resetMedia = useMemo(
    () => () => {
      setAudioTracks([])
      callbackRefs.current.onVideoTracksChange(new Map())
      callbackRefs.current.onControllerChange(null)
      callbackRefs.current.onAudioPlaybackBlockedChange(false)
    },
    [],
  )

  useEffect(() => {
    if (!active) {
      resetMedia()
      return
    }

    let cancelled = false
    let zegoSessionClosed = false
    let engine: ZegoExpressEngineInstance | null = null
    let loggedIn = false
    let connectionReady = false
    let localStream: ZegoLocalStreamLike | null = null
    let localMicrophoneEnabled = false
    let localCameraEnabled = false
    let localPublishing = false
    let localMediaOperationQueue = Promise.resolve()
    const remoteAudioTrackMap = new Map<string, EventMediaTrack>()
    const videoTrackMap = new Map<string, EventMediaTrack>()
    const remoteStreams = new Map<string, MediaStream>()
    const localUserId = joinToken.userId ?? "local"

    const publishTrackState = () => {
      setAudioTracks(Array.from(remoteAudioTrackMap.values()))
      callbackRefs.current.onVideoTracksChange(new Map(videoTrackMap))
    }

    const upsertLocalPreview = () => {
      const currentLocalStream = localStream ? getLocalMediaStream(localStream) : null
      const hasVideo = Boolean(currentLocalStream?.getVideoTracks().length)

      if (currentLocalStream && localCameraEnabled && hasVideo) {
        videoTrackMap.set(
          localUserId,
          buildMediaStreamTrack(localUserId, true, joinToken.streamId ?? `${localUserId}-local`, currentLocalStream),
        )
      } else {
        videoTrackMap.delete(localUserId)
      }

      publishTrackState()
    }

    const removeRemoteStream = (streamId: string) => {
      const currentEngine = engine
      if (currentEngine) {
        currentEngine.stopPlayingStream(streamId)
      }

      remoteStreams.delete(streamId)

      for (const [trackId] of remoteAudioTrackMap) {
        if (trackId.endsWith(`:${streamId}`)) {
          remoteAudioTrackMap.delete(trackId)
        }
      }

      for (const [participantIdentity, mediaTrack] of videoTrackMap) {
        if (!mediaTrack.isLocal && mediaTrack.id.endsWith(`:${streamId}`)) {
          videoTrackMap.delete(participantIdentity)
        }
      }

      publishTrackState()
    }

    const upsertRemoteStream = async (streamInfo: ZegoStreamInfo) => {
      if (cancelled || !engine || streamInfo.streamID === joinToken.streamId) {
        return
      }

      const remoteStream = await engine.startPlayingStream(streamInfo.streamID, { roomID: joinToken.roomId })
      if (cancelled) {
        engine.stopPlayingStream(streamInfo.streamID)
        return
      }

      remoteStreams.set(streamInfo.streamID, remoteStream)
      const participantIdentity = streamInfo.user?.userID ?? streamInfo.streamID
      const mediaTrack = buildMediaStreamTrack(participantIdentity, false, streamInfo.streamID, remoteStream)

      if (remoteStream.getAudioTracks().length > 0) {
        remoteAudioTrackMap.set(mediaTrack.id, mediaTrack)
      }

      if (remoteStream.getVideoTracks().length > 0) {
        videoTrackMap.set(participantIdentity, mediaTrack)
      }

      publishTrackState()
    }

    const handleRoomStreamUpdate = (
      _roomId: string,
      updateType: "DELETE" | "ADD",
      streamList: ZegoStreamInfo[],
    ) => {
      if (updateType === "ADD") {
        for (const streamInfo of streamList) {
          void upsertRemoteStream(streamInfo).catch((streamError) => {
            callbackRefs.current.onError(
              streamError instanceof Error ? streamError.message : "Could not play ZEGOCLOUD stream",
            )
          })
        }
        return
      }

      for (const streamInfo of streamList) {
        removeRemoteStream(streamInfo.streamID)
      }
    }

    const stopLocalPublishing = () => {
      if (engine && localPublishing && joinToken.streamId) {
        engine.stopPublishingStream(joinToken.streamId)
      }
      localPublishing = false
    }

    const destroyLocalStream = () => {
      if (engine && localStream) {
        engine.destroyStream(localStream)
      }
      localStream = null
      videoTrackMap.delete(localUserId)
      publishTrackState()
    }

    const isRoomReady = () => Boolean(engine && connectionReady && !cancelled)

    const getReadyEngine = () => {
      if (!isRoomReady() || !engine) {
        throw new Error("Call controls are reconnecting. Try again in a moment.")
      }

      return engine
    }

    const publishLocalMedia = async () => {
      const currentEngine = getReadyEngine()
      const streamId = joinToken.streamId

      if (!streamId) {
        throw new Error("ZEGOCLOUD stream id is missing")
      }

      stopLocalPublishing()
      destroyLocalStream()

      if (!localMicrophoneEnabled && !localCameraEnabled) {
        return
      }

      localStream = await currentEngine.createZegoStream({
        autoCapture: true,
        audioBitrate: 32,
        videoBitrate: {
          bitrate: 900,
          startBitrate: "default",
        },
        camera: {
          audio: localMicrophoneEnabled ? zegoAudioCaptureOptions : false,
          video: localCameraEnabled ? zegoVideoCaptureOptions : false,
        },
      })

      if (cancelled) {
        currentEngine.destroyStream(localStream)
        localStream = null
        return
      }

      if (localMicrophoneEnabled) {
        await applyGroupCallAudioConstraints(localStream)
        await enableZegoDenoise(currentEngine, localStream)
      }

      upsertLocalPreview()
      const publishingState = waitForPublishingState(currentEngine, streamId)
      const publishingStarted = currentEngine.startPublishingStream(streamId, localStream, { roomID: joinToken.roomId })
      if (!publishingStarted) {
        publishingState.cancel()
        throw new Error("Could not start ZEGOCLOUD publishing")
      }

      localPublishing = true
      await publishingState.promise
    }

    const enqueueLocalMediaOperation = (operationFactory: () => Promise<void>) => {
      const operation = localMediaOperationQueue
        .catch(() => {})
        .then(async () => {
          if (cancelled || !engine) {
            throw new Error("Call controls are reconnecting. Try again in a moment.")
          }

          getReadyEngine()
          await operationFactory()
        })

      localMediaOperationQueue = operation.catch(() => {})
      return operation
    }

    const exposeController = () => {
      if (!isRoomReady()) {
        return
      }

      callbackRefs.current.onStatusChange("Connected")
      callbackRefs.current.onAudioPlaybackBlockedChange(false)
      callbackRefs.current.onControllerChange({
        mediaSessionKey,
        disconnect: () => {
          closeZegoSession()
          resetMedia()
        },
        startAudio: async () => {
          callbackRefs.current.onAudioPlaybackBlockedChange(false)
        },
        setMicrophoneEnabled: async (enabled) => {
          getReadyEngine()
          if (enabled) {
            assertMediaAvailable("microphone")
          }
          if (enabled && !joinToken.permissions.canPublishAudio) {
            throw new Error("Microphone publishing is not allowed for this Event role.")
          }
          await enqueueLocalMediaOperation(async () => {
            localMicrophoneEnabled = enabled
            await publishLocalMedia()
          })
        },
        setCameraEnabled: async (enabled) => {
          getReadyEngine()
          if (enabled) {
            assertMediaAvailable("camera")
          }
          if (enabled && !joinToken.permissions.canPublishVideo) {
            throw new Error("Camera publishing is not allowed for this Event role.")
          }
          await enqueueLocalMediaOperation(async () => {
            localCameraEnabled = enabled
            await publishLocalMedia()
          })
        },
      })
    }

    const closeZegoSession = () => {
      if (zegoSessionClosed) {
        return
      }

      zegoSessionClosed = true
      cancelled = true
      connectionReady = false
      callbackRefs.current.onControllerChange(null)
      safeZegoCleanup(stopLocalPublishing)
      safeZegoCleanup(destroyLocalStream)
      for (const streamId of remoteStreams.keys()) {
        safeZegoCleanup(() => {
          engine?.stopPlayingStream(streamId)
        })
      }
      remoteStreams.clear()

      if (engine) {
        safeZegoCleanup(() => {
          engine?.off("roomStreamUpdate", handleRoomStreamUpdate)
        })
        if (loggedIn) {
          safeZegoCleanup(() => {
            engine?.logoutRoom(joinToken.roomId)
          })
        }
        safeZegoCleanup(() => {
          engine?.destroyEngine()
        })
      }
    }

    const connect = async () => {
      callbackRefs.current.onError(null)
      callbackRefs.current.onStatusChange("Connecting...")

      if (!joinToken.appId || !joinToken.server || !joinToken.token || !joinToken.userId) {
        callbackRefs.current.onStatusChange("Realtime is not configured")
        return
      }

      const { ZegoExpressEngine } = await import("zego-express-engine-webrtc") as {
        ZegoExpressEngine: ZegoExpressEngineConstructor
      }
      if (cancelled) {
        return
      }

      engine = new ZegoExpressEngine(joinToken.appId, joinToken.server, { scenario: 4 })
      engine.on("roomStreamUpdate", handleRoomStreamUpdate)

      const loggedInSuccessfully = await engine.loginRoom(
        joinToken.roomId,
        joinToken.token,
        {
          userID: joinToken.userId,
          userName: joinToken.userName ?? joinToken.userId,
        },
        { userUpdate: true },
      )

      if (!loggedInSuccessfully) {
        throw new Error("Could not login to ZEGOCLOUD room")
      }

      if (cancelled) {
        engine.logoutRoom(joinToken.roomId)
        engine.destroyEngine()
        return
      }

      loggedIn = true
      connectionReady = true
      exposeController()
      publishTrackState()
    }

    connect().catch((connectError) => {
      if (cancelled) {
        return
      }

      resetMedia()
      callbackRefs.current.onStatusChange(null)
      callbackRefs.current.onError(
        connectError instanceof Error ? connectError.message : "Could not connect to ZEGOCLOUD",
      )
    })

    return () => {
      closeZegoSession()
      resetMedia()
    }
  }, [
    active,
    joinToken.appId,
    joinToken.permissions.canPublishAudio,
    joinToken.permissions.canPublishVideo,
    joinToken.roomId,
    joinToken.server,
    joinToken.streamId,
    joinToken.token,
    joinToken.userId,
    joinToken.userName,
    mediaSessionKey,
    resetMedia,
  ])

  return (
    <>
      {audioTracks.map((track) => (
        <EventAudioTrack key={track.id} mediaTrack={track} />
      ))}
    </>
  )
}
