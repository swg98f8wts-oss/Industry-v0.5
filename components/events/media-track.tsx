"use client"

import { useEffect, useRef } from "react"

export type EventMediaTrack = {
  id: string
  participantIdentity: string
  isLocal: boolean
  track: {
    attach: (element: HTMLMediaElement) => HTMLMediaElement
    detach: (element: HTMLMediaElement) => HTMLMediaElement
  }
}

export function EventAudioTrack({ mediaTrack }: { mediaTrack: EventMediaTrack }) {
  const audioRef = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    const element = audioRef.current
    if (!element) {
      return
    }

    mediaTrack.track.attach(element)
    element.play().catch(() => {
      // Mobile browsers may require a gesture before playback; the track stays attached.
    })

    return () => {
      mediaTrack.track.detach(element)
    }
  }, [mediaTrack])

  return (
    <audio
      ref={audioRef}
      autoPlay
      muted={mediaTrack.isLocal}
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

export function EventVideoTrack({ mediaTrack }: { mediaTrack: EventMediaTrack }) {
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

export function buildMediaStreamTrack(
  participantIdentity: string,
  isLocal: boolean,
  streamId: string,
  stream: MediaStream,
): EventMediaTrack {
  return {
    id: `${isLocal ? "local" : participantIdentity}:${streamId}`,
    participantIdentity,
    isLocal,
    track: {
      attach: (element) => {
        element.srcObject = stream
        return element
      },
      detach: (element) => {
        if (element.srcObject === stream) {
          element.srcObject = null
        }

        return element
      },
    },
  }
}
