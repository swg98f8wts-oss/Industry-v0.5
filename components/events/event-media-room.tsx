"use client"

import { useEffect, useState } from "react"

import LiveKitRoom, { type EventMediaController } from "@/components/events/livekit-room"
import type { EventMediaTrack } from "@/components/events/media-track"
import ZegoCloudRoom from "@/components/events/zegocloud-room"
import type { CreateJoinTokenResult } from "@/lib/realtime/types"

type EventMediaRoomProps = {
  eventId: string
  mediaSessionKey: string
  active: boolean
  onControllerChange: (controller: EventMediaController | null) => void
  onError: (message: string | null) => void
  onStatusChange: (status: string | null) => void
  onAudioPlaybackBlockedChange: (blocked: boolean) => void
  onVideoTracksChange: (tracks: Map<string, EventMediaTrack>) => void
}

type JoinResponse = {
  token?: CreateJoinTokenResult
}

export default function EventMediaRoom({
  eventId,
  mediaSessionKey,
  active,
  onControllerChange,
  onError,
  onStatusChange,
  onAudioPlaybackBlockedChange,
  onVideoTracksChange,
}: EventMediaRoomProps) {
  const [token, setToken] = useState<CreateJoinTokenResult | null>(null)

  useEffect(() => {
    const abortController = new AbortController()
    let cancelled = false

    const resetMedia = () => {
      setToken(null)
      onControllerChange(null)
      onAudioPlaybackBlockedChange(false)
      onVideoTracksChange(new Map())
    }

    if (!active) {
      resetMedia()
      onStatusChange(null)
      return
    }

    resetMedia()
    onError(null)
    onStatusChange("Connecting...")

    const join = async () => {
      const response = await fetch(`/api/events/${eventId}/join`, {
        method: "POST",
        signal: abortController.signal,
      })
      const payload = await response.json().catch(() => null) as JoinResponse & { error?: string } | null

      if (!response.ok) {
        throw new Error(payload?.error || "Could not join realtime room")
      }

      if (!payload?.token) {
        throw new Error("Realtime provider did not return a join token")
      }

      if (!cancelled) {
        setToken(payload.token)
      }
    }

    join().catch((joinError) => {
      if (cancelled || abortController.signal.aborted) {
        return
      }

      resetMedia()
      onStatusChange(null)
      onError(joinError instanceof Error ? joinError.message : "Could not join realtime room")
    })

    return () => {
      cancelled = true
      abortController.abort()
      resetMedia()
    }
  }, [
    active,
    eventId,
    mediaSessionKey,
    onAudioPlaybackBlockedChange,
    onControllerChange,
    onError,
    onStatusChange,
    onVideoTracksChange,
  ])

  if (!active || !token) {
    return null
  }

  if (token.provider === "zegocloud") {
    return (
      <ZegoCloudRoom
        joinToken={token}
        mediaSessionKey={mediaSessionKey}
        active={active}
        onControllerChange={onControllerChange}
        onError={onError}
        onStatusChange={onStatusChange}
        onAudioPlaybackBlockedChange={onAudioPlaybackBlockedChange}
        onVideoTracksChange={onVideoTracksChange}
      />
    )
  }

  if (token.provider === "livekit") {
    return (
      <LiveKitRoom
        joinToken={token}
        mediaSessionKey={mediaSessionKey}
        active={active}
        onControllerChange={onControllerChange}
        onError={onError}
        onStatusChange={onStatusChange}
        onAudioPlaybackBlockedChange={onAudioPlaybackBlockedChange}
        onVideoTracksChange={onVideoTracksChange}
      />
    )
  }

  return null
}
