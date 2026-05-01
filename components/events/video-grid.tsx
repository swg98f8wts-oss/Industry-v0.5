"use client"

import { VideoOff } from "lucide-react"

import { LiveKitVideoTrack, type EventMediaTrack } from "@/components/events/livekit-room"
import UserAvatar from "@/components/user-avatar"
import type { EventParticipant } from "@/lib/events/types"

export default function VideoGrid({
  speakers,
  videoTracks,
}: {
  speakers: EventParticipant[]
  videoTracks?: Map<string, EventMediaTrack>
}) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(142px, 1fr))",
        gap: "10px",
      }}
    >
      {speakers.map((participant) => {
        const isCameraOn = participant.camera_status === "on"
        const mediaTrack = videoTracks?.get(participant.user_id)

        return (
          <div
            key={participant.id}
            style={{
              position: "relative",
              minHeight: 154,
              aspectRatio: "4 / 3",
              borderRadius: "18px",
              border: "1px solid var(--ui-border-stronger)",
              background: isCameraOn
                ? "linear-gradient(135deg, rgba(29, 155, 240, 0.28), rgba(255, 255, 255, 0.06))"
                : "var(--ui-surface-2)",
              overflow: "hidden",
              display: "grid",
              placeItems: "center",
            }}
          >
            <div
              aria-hidden
              style={{
                position: "absolute",
                inset: 0,
                background: isCameraOn
                  ? "linear-gradient(180deg, rgba(29, 155, 240, 0.16), transparent 58%)"
                  : "transparent",
              }}
            />
            {isCameraOn && mediaTrack ? (
              <LiveKitVideoTrack mediaTrack={mediaTrack} />
            ) : isCameraOn ? (
              <div
                aria-hidden
                style={{
                  width: "58%",
                  height: "46%",
                  borderRadius: "999px",
                  border: "1px solid rgba(255, 255, 255, 0.16)",
                  background: "rgba(255, 255, 255, 0.07)",
                  boxShadow: "0 0 34px rgba(29, 155, 240, 0.22)",
                }}
              />
            ) : (
              <div style={{ display: "grid", placeItems: "center", gap: "10px", position: "relative", zIndex: 1 }}>
                <UserAvatar
                  src={participant.user.avatar_url}
                  initials={participant.user.avatar_initials}
                  color={participant.user.avatar_color}
                  size={54}
                  alt={participant.user.display_name}
                />
                <VideoOff size={17} color="var(--ui-muted)" />
              </div>
            )}
            <div
              style={{
                position: "absolute",
                left: 10,
                right: 10,
                bottom: 10,
                display: "flex",
                justifyContent: "space-between",
                gap: "8px",
                alignItems: "center",
                color: "#fff",
                textShadow: "0 1px 12px rgba(0, 0, 0, 0.38)",
                fontFamily: "var(--font-sans)",
                fontSize: "12px",
                fontWeight: 800,
              }}
            >
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {participant.user.display_name}
              </span>
              <span style={{ color: participant.mic_status === "muted" ? "var(--ui-muted)" : "#fff", flexShrink: 0 }}>
                {participant.mic_status === "muted" ? "Muted" : "Live"}
              </span>
            </div>
          </div>
        )
      })}
    </div>
  )
}
