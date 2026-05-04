"use client"

import { Headphones, Users, Video } from "lucide-react"

import UserAvatar from "@/components/user-avatar"
import type { Event as LiveEvent } from "@/lib/events/types"

export default function EventCard({
  event,
  joining,
  labels,
  onJoin,
}: {
  event: LiveEvent
  joining?: boolean
  labels: {
    liveNow: string
    audio: string
    video: string
    join: string
    speakers: string
    listeners: string
  }
  onJoin: (event: LiveEvent) => void
}) {
  const isVideo = event.event_type === "video"

  return (
    <div
      style={{
        border: "1px solid var(--ui-border)",
        borderRadius: "18px",
        background: "var(--ui-panel)",
        padding: "16px",
        display: "grid",
        gap: "14px",
        boxShadow: "0 18px 42px -36px var(--ui-shadow)",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", alignItems: "flex-start" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "7px",
              minHeight: "26px",
              padding: "0 10px",
              borderRadius: "999px",
              background: "rgba(29, 155, 240, 0.14)",
              color: "var(--ui-primary)",
              fontFamily: "var(--font-mono)",
              fontSize: "11px",
              fontWeight: 800,
            }}
          >
            <span
              aria-hidden
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                background: "var(--ui-primary)",
                boxShadow: "0 0 14px var(--ui-primary-shadow)",
              }}
            />
            {labels.liveNow}
          </span>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              minHeight: "26px",
              padding: "0 10px",
              borderRadius: "999px",
              border: "1px solid var(--ui-border-stronger)",
              color: "var(--ui-text-strong)",
              fontFamily: "var(--font-sans)",
              fontSize: "12px",
              fontWeight: 750,
            }}
          >
            {isVideo ? <Video size={14} /> : <Headphones size={14} />}
            {isVideo ? labels.video : labels.audio}
          </span>
        </div>
      </div>

      <div style={{ display: "grid", gap: "8px" }}>
        <div
          style={{
            color: "var(--ui-text)",
            fontFamily: "var(--font-sans)",
            fontSize: "19px",
            lineHeight: 1.12,
            fontWeight: 850,
            overflowWrap: "anywhere",
          }}
        >
          {event.title}
        </div>
        {event.description ? (
          <div
            style={{
              color: "var(--ui-muted-strong)",
              fontFamily: "var(--font-sans)",
              fontSize: "14px",
              lineHeight: 1.45,
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {event.description}
          </div>
        ) : null}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
        <UserAvatar
          src={event.host.avatar_url}
          initials={event.host.avatar_initials}
          color={event.host.avatar_color}
          size={32}
          alt={event.host.display_name}
        />
        <div style={{ minWidth: 0 }}>
          <div style={{ color: "var(--ui-text)", fontSize: "13px", fontWeight: 760, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {event.host.display_name}
          </div>
          <div style={{ color: "var(--ui-muted)", fontFamily: "var(--font-mono)", fontSize: "11px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            @{event.host.username}
          </div>
        </div>
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: "12px",
          alignItems: "center",
          flexWrap: "wrap",
          borderTop: "1px solid var(--ui-border-subtle)",
          paddingTop: "12px",
        }}
      >
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", color: "var(--ui-muted-strong)", fontSize: "12px", fontFamily: "var(--font-mono)" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
            <Users size={14} />
            {event.speakers_count} {labels.speakers}
          </span>
          <span>{event.listeners_count} {labels.listeners}</span>
        </div>
        <button
          type="button"
          onClick={() => onJoin(event)}
          disabled={joining}
          style={{
            minHeight: 36,
            padding: "0 16px",
            borderRadius: "999px",
            border: "none",
            background: "var(--ui-primary)",
            color: "#fff",
            fontFamily: "var(--font-sans)",
            fontSize: "13px",
            fontWeight: 800,
            cursor: joining ? "default" : "pointer",
            opacity: joining ? 0.65 : 1,
          }}
        >
          {joining ? "..." : labels.join}
        </button>
      </div>
    </div>
  )
}
