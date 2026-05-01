"use client"

import { useEffect, useMemo, useRef, useState } from "react"

import type { Room as LiveKitRoomInstance } from "livekit-client"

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
  disconnect: () => void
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
}

type ParticipantLike = {
  identity: string
  trackPublications: Map<string, TrackPublicationLike>
}

type LocalMediaKind = "camera" | "microphone"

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

function getPublishedTracks(participant: ParticipantLike, isLocal: boolean) {
  const audioTracks: EventMediaTrack[] = []
  const videoTracks: EventMediaTrack[] = []

  participant.trackPublications.forEach((publication, publicationId) => {
    const track = publication.track
    if (!track) {
      return
    }

    const mediaTrack = {
      id: `${isLocal ? "local" : participant.identity}:${publicationId}`,
      participantIdentity: participant.identity,
      isLocal,
      track,
    }

    if (publication.source === "microphone") {
      audioTracks.push(mediaTrack)
    }

    if (publication.source === "camera") {
      videoTracks.push(mediaTrack)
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

  return <audio ref={audioRef} autoPlay playsInline style={{ display: "none" }} />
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
  onVideoTracksChange,
}: {
  eventId: string
  mediaSessionKey: string
  active: boolean
  onControllerChange: (controller: EventMediaController | null) => void
  onError: (message: string | null) => void
  onStatusChange: (status: string | null) => void
  onVideoTracksChange: (tracks: Map<string, EventMediaTrack>) => void
}) {
  const [audioTracks, setAudioTracks] = useState<EventMediaTrack[]>([])
  const callbackRefs = useRef({
    onControllerChange,
    onError,
    onStatusChange,
    onVideoTracksChange,
  })

  useEffect(() => {
    callbackRefs.current = {
      onControllerChange,
      onError,
      onStatusChange,
      onVideoTracksChange,
    }
  }, [onControllerChange, onError, onStatusChange, onVideoTracksChange])

  const resetMedia = useMemo(
    () => () => {
      setAudioTracks([])
      callbackRefs.current.onVideoTracksChange(new Map())
      callbackRefs.current.onControllerChange(null)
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
    const localMediaOperationQueues = {
      camera: Promise.resolve(),
      microphone: Promise.resolve(),
    }

    const refreshTracks = () => {
      if (!room || cancelled) {
        return
      }

      const tracks = collectRoomTracks(room)
      setAudioTracks(tracks.audioTracks)
      callbackRefs.current.onVideoTracksChange(tracks.videoTracks)
    }

    const enqueueLocalMediaOperation = (kind: LocalMediaKind, operationFactory: () => Promise<void>) => {
      const operation = localMediaOperationQueues[kind]
        .catch(() => {})
        .then(async () => {
          if (cancelled || !room) {
            throw new Error("Call controls are reconnecting. Try again in a moment.")
          }

          await operationFactory()
          refreshTracks()
        })

      localMediaOperationQueues[kind] = operation.catch(() => {})
      return operation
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

      room = new Room({ adaptiveStream: true, dynacast: true })
      room.on(RoomEvent.TrackSubscribed, refreshTracks)
      room.on(RoomEvent.TrackUnsubscribed, refreshTracks)
      room.on(RoomEvent.TrackPublished, refreshTracks)
      room.on(RoomEvent.TrackUnpublished, refreshTracks)
      room.on(RoomEvent.LocalTrackPublished, refreshTracks)
      room.on(RoomEvent.LocalTrackUnpublished, refreshTracks)
      room.on(RoomEvent.ParticipantConnected, refreshTracks)
      room.on(RoomEvent.ParticipantDisconnected, refreshTracks)
      room.on(RoomEvent.Disconnected, () => {
        if (cancelled) {
          return
        }

        resetMedia()
        callbackRefs.current.onStatusChange("Disconnected")
      })

      await room.connect(providerUrl, participantToken)
      if (cancelled || !room) {
        return
      }

      await room.startAudio().catch(() => {})
      callbackRefs.current.onStatusChange("Connected")
      callbackRefs.current.onControllerChange({
        disconnect: () => room?.disconnect(),
        setCameraEnabled: async (enabled) => {
          if (enabled) {
            assertMediaAvailable("camera")
          }
          await enqueueLocalMediaOperation("camera", async () => {
            await room?.localParticipant.setCameraEnabled(enabled)
          })
        },
        setMicrophoneEnabled: async (enabled) => {
          if (enabled) {
            assertMediaAvailable("microphone")
          }
          await enqueueLocalMediaOperation("microphone", async () => {
            await room?.localParticipant.setMicrophoneEnabled(enabled)
          })
        },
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
      room?.disconnect()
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
