"use client"

import { useEffect, useMemo, useRef, useState } from "react"

import type { EventType, ParticipantPermissions } from "@/lib/events/types"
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
    permissions?: ParticipantPermissions
  }
  permissions?: ParticipantPermissions
}

type TrackPublicationLike = {
  track?: EventMediaTrack["track"] | null
  source?: string
}

type ParticipantLike = {
  identity: string
  trackPublications: Map<string, TrackPublicationLike>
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

function formatMediaError(error: unknown, kind: "microphone" | "camera") {
  const fallback = `${kind === "microphone" ? "Microphone" : "Camera"} could not start`
  const message = error instanceof Error ? error.message : fallback

  if (message.toLowerCase().includes("permission")) {
    return `${kind === "microphone" ? "Microphone" : "Camera"} permission was denied`
  }

  if (message.toLowerCase().includes("requested device not found")) {
    return `${kind === "microphone" ? "Microphone" : "Camera"} device was not found`
  }

  return message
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
  eventType,
  active,
  onControllerChange,
  onError,
  onLocalMediaChange,
  onStatusChange,
  onVideoTracksChange,
}: {
  eventId: string
  eventType: EventType
  active: boolean
  onControllerChange: (controller: EventMediaController | null) => void
  onError: (message: string | null) => void
  onLocalMediaChange: (state: { cameraEnabled?: boolean; microphoneEnabled?: boolean }) => void
  onStatusChange: (status: string | null) => void
  onVideoTracksChange: (tracks: Map<string, EventMediaTrack>) => void
}) {
  const [audioTracks, setAudioTracks] = useState<EventMediaTrack[]>([])

  const resetMedia = useMemo(
    () => () => {
      setAudioTracks([])
      onVideoTracksChange(new Map())
      onControllerChange(null)
    },
    [onControllerChange, onVideoTracksChange],
  )

  useEffect(() => {
    if (!active) {
      resetMedia()
      return
    }

    const abortController = new AbortController()
    let cancelled = false
    let room: LiveKitRoomInstance | null = null

    const refreshTracks = () => {
      if (!room || cancelled) {
        return
      }

      const tracks = collectRoomTracks(room)
      setAudioTracks(tracks.audioTracks)
      onVideoTracksChange(tracks.videoTracks)
    }

    const connect = async () => {
      onError(null)
      onStatusChange("Connecting...")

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
      const permissions = token?.permissions ?? joinPayload?.permissions

      if (!providerUrl || !participantToken) {
        onStatusChange("Realtime is not configured")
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
        resetMedia()
        onStatusChange("Disconnected")
      })

      await room.connect(providerUrl, participantToken)
      if (cancelled || !room) {
        return
      }

      await room.startAudio().catch(() => {})
      onStatusChange("Connected")
      onControllerChange({
        disconnect: () => room?.disconnect(),
        setCameraEnabled: async (enabled) => {
          if (enabled) {
            assertMediaAvailable("camera")
          }
          await room?.localParticipant.setCameraEnabled(enabled)
          refreshTracks()
        },
        setMicrophoneEnabled: async (enabled) => {
          if (enabled) {
            assertMediaAvailable("microphone")
          }
          await room?.localParticipant.setMicrophoneEnabled(enabled)
          refreshTracks()
        },
      })
      refreshTracks()

      const mediaErrors: string[] = []
      if (permissions?.canPublishAudio) {
        try {
          assertMediaAvailable("microphone")
          await room.localParticipant.setMicrophoneEnabled(true)
          onLocalMediaChange({ microphoneEnabled: true })
        } catch (mediaError) {
          mediaErrors.push(formatMediaError(mediaError, "microphone"))
        }
      }

      if (eventType === "video" && permissions?.canPublishVideo) {
        try {
          assertMediaAvailable("camera")
          await room.localParticipant.setCameraEnabled(true)
          onLocalMediaChange({ cameraEnabled: true })
        } catch (mediaError) {
          mediaErrors.push(formatMediaError(mediaError, "camera"))
        }
      }

      if (mediaErrors.length > 0) {
        onError([...new Set(mediaErrors)].join(" "))
      }

      refreshTracks()
    }

    connect().catch((connectError) => {
      if (cancelled || abortController.signal.aborted) {
        return
      }

      resetMedia()
      onStatusChange(null)
      const message = connectError instanceof Error ? connectError.message : "Could not connect to LiveKit"
      onError(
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
    eventType,
    onControllerChange,
    onError,
    onLocalMediaChange,
    onStatusChange,
    onVideoTracksChange,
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
