"use client"

import { useEffect, useMemo, useRef, useState } from "react"

import type {
  LocalParticipant,
  LocalTrackPublication,
  RemoteParticipant,
  RemoteTrack,
  RemoteTrackPublication,
  Room as LiveKitRoomInstance,
} from "livekit-client"

export type EventMediaTrack = {
  id: string
  participantIdentity: string
  isLocal: boolean
  track: {
    attach: (element: HTMLMediaElement) => HTMLMediaElement
    detach: (element: HTMLMediaElement) => HTMLMediaElement
  }
}

export type EventMediaController = {
  mediaSessionKey: string
  disconnect: () => void
  startAudio: () => Promise<void>
  setCameraEnabled: (enabled: boolean) => Promise<void>
  setMicrophoneEnabled: (enabled: boolean) => Promise<void>
}

type JoinResponse = {
  token?: {
    token?: string
    providerUrl?: string | null
    roomId?: string
  }
}

type TrackPublicationLike = {
  track?: EventMediaTrack["track"] | null
  source?: string
  trackSid?: string
}

type ParticipantLike = {
  identity: string
  trackPublications: Map<string, TrackPublicationLike>
}

type LocalMediaKind = "camera" | "microphone"
type MediaTrackSource = "microphone" | "camera"

const lowBandwidthAudioCaptureOptions = {
  autoGainControl: true,
  echoCancellation: true,
  noiseSuppression: true,
}

const lowBandwidthVideoCaptureOptions = {
  resolution: {
    width: 640,
    height: 360,
  },
  frameRate: 24,
}

const lowBandwidthPublishDefaults = {
  dtx: true,
  red: true,
  simulcast: false,
  stopMicTrackOnMute: true,
  videoEncoding: {
    maxBitrate: 900_000,
    maxFramerate: 24,
  },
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

function getMediaTrackSource(publication: TrackPublicationLike): MediaTrackSource | null {
  return publication.source === "microphone" || publication.source === "camera" ? publication.source : null
}

function buildMediaTrack(
  participantIdentity: string,
  isLocal: boolean,
  publication: TrackPublicationLike,
  publicationId: string,
  trackOverride?: EventMediaTrack["track"] | null,
) {
  const source = getMediaTrackSource(publication)
  const track = trackOverride ?? publication.track

  if (!source || !track) {
    return null
  }

  return {
    source,
    mediaTrack: {
      id: `${isLocal ? "local" : participantIdentity}:${publication.trackSid ?? publicationId}`,
      participantIdentity,
      isLocal,
      track,
    },
  }
}

function getPublishedTracks(participant: ParticipantLike, isLocal: boolean) {
  const audioTracks: EventMediaTrack[] = []
  const videoTracks: EventMediaTrack[] = []

  participant.trackPublications.forEach((publication, publicationId) => {
    const builtTrack = buildMediaTrack(participant.identity, isLocal, publication, publicationId)
    if (!builtTrack) {
      return
    }

    if (builtTrack.source === "microphone") {
      audioTracks.push(builtTrack.mediaTrack)
    }

    if (builtTrack.source === "camera") {
      videoTracks.push(builtTrack.mediaTrack)
    }
  })

  return { audioTracks, videoTracks }
}

function collectRoomTracks(room: LiveKitRoomInstance) {
  const audioTracks: EventMediaTrack[] = []
  const videoTracks = new Map<string, EventMediaTrack>()

  const localTracks = getPublishedTracks(room.localParticipant as ParticipantLike, true)
  for (const track of localTracks.videoTracks) {
    videoTracks.set(track.participantIdentity, track)
  }

  room.remoteParticipants.forEach((participant) => {
    const tracks = getPublishedTracks(participant as ParticipantLike, false)
    audioTracks.push(...tracks.audioTracks)
    for (const track of tracks.videoTracks) {
      videoTracks.set(track.participantIdentity, track)
    }
  })

  return { audioTracks, videoTracks }
}

function LiveKitAudioTrack({ mediaTrack }: { mediaTrack: EventMediaTrack }) {
  const audioRef = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    const element = audioRef.current
    if (!element) {
      return
    }

    mediaTrack.track.attach(element)
    element.play().catch(() => {
      // Mobile browsers may require a gesture before playback; LiveKit keeps the track attached.
    })

    return () => {
      mediaTrack.track.detach(element)
    }
  }, [mediaTrack])

  return (
    <audio
      ref={audioRef}
      autoPlay
      playsInline
      style={{
        position: "absolute",
        width: 1,
        height: 1,
        opacity: 0,
        pointerEvents: "none",
      }}
    />
  )
}

export function LiveKitVideoTrack({ mediaTrack }: { mediaTrack: EventMediaTrack }) {
  const videoRef = useRef<HTMLVideoElement | null>(null)

  useEffect(() => {
    const element = videoRef.current
    if (!element) {
      return
    }

    mediaTrack.track.attach(element)
    element.play().catch(() => {})

    return () => {
      mediaTrack.track.detach(element)
    }
  }, [mediaTrack])

  return (
    <video
      ref={videoRef}
      autoPlay
      muted={mediaTrack.isLocal}
      playsInline
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        objectFit: "cover",
        background: "#000",
      }}
    />
  )
}

export default function LiveKitRoom({
  eventId,
  mediaSessionKey,
  active,
  onControllerChange,
  onError,
  onStatusChange,
  onAudioPlaybackBlockedChange,
  onVideoTracksChange,
}: {
  eventId: string
  mediaSessionKey: string
  active: boolean
  onControllerChange: (controller: EventMediaController | null) => void
  onError: (message: string | null) => void
  onStatusChange: (status: string | null) => void
  onAudioPlaybackBlockedChange: (blocked: boolean) => void
  onVideoTracksChange: (tracks: Map<string, EventMediaTrack>) => void
}) {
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

    const abortController = new AbortController()
    let cancelled = false
    let room: LiveKitRoomInstance | null = null
    let connectionReady = false
    const audioTrackMap = new Map<string, EventMediaTrack>()
    const videoTrackMap = new Map<string, EventMediaTrack>()
    const localMediaOperationQueues = {
      camera: Promise.resolve(),
      microphone: Promise.resolve(),
    }

    const publishTrackState = () => {
      setAudioTracks(Array.from(audioTrackMap.values()))
      callbackRefs.current.onVideoTracksChange(new Map(videoTrackMap))
    }

    const refreshTracks = () => {
      if (!room || cancelled) {
        return
      }

      const tracks = collectRoomTracks(room)
      audioTrackMap.clear()
      videoTrackMap.clear()

      for (const track of tracks.audioTracks) {
        audioTrackMap.set(track.id, track)
      }

      tracks.videoTracks.forEach((track, participantIdentity) => {
        videoTrackMap.set(participantIdentity, track)
      })

      publishTrackState()
    }

    const upsertMediaTrack = (
      participantIdentity: string,
      isLocal: boolean,
      publication: TrackPublicationLike,
      trackOverride?: EventMediaTrack["track"] | null,
    ) => {
      const builtTrack = buildMediaTrack(
        participantIdentity,
        isLocal,
        publication,
        publication.trackSid ?? `${participantIdentity}:${publication.source ?? "unknown"}`,
        trackOverride,
      )

      if (!builtTrack) {
        return
      }

      if (builtTrack.source === "microphone" && !isLocal) {
        audioTrackMap.set(builtTrack.mediaTrack.id, builtTrack.mediaTrack)
      }

      if (builtTrack.source === "camera") {
        videoTrackMap.set(participantIdentity, builtTrack.mediaTrack)
      }

      publishTrackState()
    }

    const removeMediaTrack = (
      participantIdentity: string,
      isLocal: boolean,
      publication: TrackPublicationLike,
    ) => {
      const source = getMediaTrackSource(publication)
      const mediaTrackId = `${isLocal ? "local" : participantIdentity}:${publication.trackSid ?? `${participantIdentity}:${publication.source ?? "unknown"}`}`

      if (source === "microphone" && !isLocal) {
        audioTrackMap.delete(mediaTrackId)
      }

      if (source === "camera") {
        videoTrackMap.delete(participantIdentity)
      }

      publishTrackState()
    }

    const isRoomReady = () => Boolean(room && connectionReady && !cancelled)

    const getReadyRoom = () => {
      if (!isRoomReady()) {
        throw new Error("Call controls are reconnecting. Try again in a moment.")
      }

      return room as LiveKitRoomInstance
    }

    const updateAudioPlaybackState = () => {
      if (!room || cancelled) {
        return
      }

      const blocked = !room.canPlaybackAudio
      callbackRefs.current.onAudioPlaybackBlockedChange(blocked)

      if (blocked) {
        callbackRefs.current.onStatusChange("Tap Enable audio")
      }
    }

    const startAudio = async () => {
      const readyRoom = getReadyRoom()

      await readyRoom.startAudio()
      updateAudioPlaybackState()
    }

    const enqueueLocalMediaOperation = (kind: LocalMediaKind, operationFactory: () => Promise<void>) => {
      const operation = localMediaOperationQueues[kind]
        .catch(() => {})
        .then(async () => {
          if (cancelled || !room) {
            throw new Error("Call controls are reconnecting. Try again in a moment.")
          }

          getReadyRoom()
          await operationFactory()
          refreshTracks()
        })

      localMediaOperationQueues[kind] = operation.catch(() => {})
      return operation
    }

    const exposeController = () => {
      if (!isRoomReady()) {
        return
      }

      callbackRefs.current.onStatusChange("Connected")
      callbackRefs.current.onControllerChange({
        mediaSessionKey,
        disconnect: () => room?.disconnect(true),
        startAudio,
        setCameraEnabled: async (enabled) => {
          getReadyRoom()
          if (enabled) {
            assertMediaAvailable("camera")
          }
          await enqueueLocalMediaOperation("camera", async () => {
            await room?.localParticipant.setCameraEnabled(
              enabled,
              lowBandwidthVideoCaptureOptions,
              lowBandwidthPublishDefaults,
            )
          })
        },
        setMicrophoneEnabled: async (enabled) => {
          getReadyRoom()
          if (enabled) {
            assertMediaAvailable("microphone")
          }
          await enqueueLocalMediaOperation("microphone", async () => {
            await room?.localParticipant.setMicrophoneEnabled(
              enabled,
              lowBandwidthAudioCaptureOptions,
              lowBandwidthPublishDefaults,
            )
          })
        },
      })
    }

    const clearControllerForReconnect = () => {
      if (cancelled) {
        return
      }

      connectionReady = false
      callbackRefs.current.onControllerChange(null)
      callbackRefs.current.onStatusChange("Reconnecting...")
    }

    const connect = async () => {
      callbackRefs.current.onError(null)
      callbackRefs.current.onStatusChange("Connecting...")

      const joinResponse = await fetch(`/api/events/${eventId}/join`, {
        method: "POST",
        signal: abortController.signal,
      })
      const joinPayload = await joinResponse.json().catch(() => null) as JoinResponse | null

      if (!joinResponse.ok) {
        throw new Error(joinPayload && "error" in joinPayload ? String(joinPayload.error) : "Could not join LiveKit room")
      }

      const token = joinPayload?.token
      const providerUrl = token?.providerUrl
      const participantToken = token?.token

      if (!providerUrl || !participantToken) {
        callbackRefs.current.onStatusChange("Realtime is not configured")
        return
      }

      const { Room, RoomEvent } = await import("livekit-client")
      if (cancelled) {
        return
      }

      room = new Room({
        adaptiveStream: true,
        dynacast: true,
        stopLocalTrackOnUnpublish: true,
        disconnectOnPageLeave: true,
        publishDefaults: lowBandwidthPublishDefaults,
        audioCaptureDefaults: lowBandwidthAudioCaptureOptions,
        videoCaptureDefaults: lowBandwidthVideoCaptureOptions,
      })
      room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
        upsertMediaTrack(
          (participant as RemoteParticipant).identity,
          false,
          publication as RemoteTrackPublication,
          track as RemoteTrack,
        )
      })
      room.on(RoomEvent.TrackUnsubscribed, (_track, publication, participant) => {
        removeMediaTrack((participant as RemoteParticipant).identity, false, publication as RemoteTrackPublication)
      })
      room.on(RoomEvent.TrackPublished, refreshTracks)
      room.on(RoomEvent.TrackUnpublished, (publication, participant) => {
        removeMediaTrack((participant as RemoteParticipant).identity, false, publication as RemoteTrackPublication)
      })
      room.on(RoomEvent.LocalTrackPublished, (publication, participant) => {
        upsertMediaTrack(
          (participant as LocalParticipant).identity,
          true,
          publication as LocalTrackPublication,
          (publication as LocalTrackPublication).track,
        )
      })
      room.on(RoomEvent.LocalTrackUnpublished, (publication, participant) => {
        removeMediaTrack((participant as LocalParticipant).identity, true, publication as LocalTrackPublication)
      })
      room.on(RoomEvent.ParticipantConnected, refreshTracks)
      room.on(RoomEvent.ParticipantDisconnected, refreshTracks)
      room.on(RoomEvent.AudioPlaybackStatusChanged, updateAudioPlaybackState)
      room.on(RoomEvent.SignalReconnecting, clearControllerForReconnect)
      room.on(RoomEvent.Reconnecting, clearControllerForReconnect)
      room.on(RoomEvent.Reconnected, () => {
        if (cancelled || !room) {
          return
        }

        connectionReady = true
        exposeController()
        updateAudioPlaybackState()
        refreshTracks()
      })
      room.on(RoomEvent.Disconnected, () => {
        if (cancelled) {
          return
        }

        connectionReady = false
        resetMedia()
        callbackRefs.current.onStatusChange("Disconnected")
      })

      await room.connect(providerUrl, participantToken, { autoSubscribe: true })
      if (cancelled || !room) {
        return
      }

      connectionReady = true
      exposeController()
      await startAudio().catch(() => {
        updateAudioPlaybackState()
      })
      refreshTracks()
    }

    connect().catch((connectError) => {
      if (cancelled || abortController.signal.aborted) {
        return
      }

      resetMedia()
      callbackRefs.current.onStatusChange(null)
      const message = connectError instanceof Error ? connectError.message : "Could not connect to LiveKit"
      callbackRefs.current.onError(
        message.toLowerCase().includes("access denied")
          ? "LiveKit access denied. Restart the server after updating LIVEKIT env and rejoin."
          : message,
      )
    })

    return () => {
      cancelled = true
      abortController.abort()
      room?.disconnect(true)
      resetMedia()
    }
  }, [
    active,
    eventId,
    mediaSessionKey,
    resetMedia,
  ])

  return (
    <>
      {audioTracks.map((track) => (
        <LiveKitAudioTrack key={track.id} mediaTrack={track} />
      ))}
    </>
  )
}
