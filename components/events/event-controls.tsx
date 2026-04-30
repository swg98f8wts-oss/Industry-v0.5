"use client"

import { Flag, Hand, LogOut, MicOff, Power, Video, VideoOff } from "lucide-react"

import type { Event as LiveEvent, EventParticipant, EventRole } from "@/lib/events/types"

export default function EventControls({
  event,
  currentUserRole,
  currentParticipant,
  pendingAction,
  onRaiseHand,
  onLeave,
  onEnd,
  onToggleCamera,
  onMuteSelf,
  onReportEvent,
}: {
  event: LiveEvent
  currentUserRole: EventRole | null
  currentParticipant: EventParticipant | null
  pendingAction?: string | null
  onRaiseHand: () => void
  onLeave: () => void
  onEnd: () => void
  onToggleCamera: (enabled: boolean) => void
  onMuteSelf: () => void
  onReportEvent: () => void
}) {
  const isHost = currentUserRole === "host"
  const canUseCamera = event.event_type === "video" && (currentUserRole === "host" || currentUserRole === "speaker")
  const isCameraOn = currentParticipant?.camera_status === "on"
  const canRaiseHand = currentUserRole === "listener"
  const handRaised = Boolean(currentParticipant?.hand_raised)
  const isEnded = event.status === "ended"

  return (
    <div
      style={{
        display: "flex",
        gap: "8px",
        flexWrap: "wrap",
        alignItems: "center",
        paddingTop: "12px",
        borderTop: "1px solid var(--ui-border)",
      }}
    >
      {!isEnded && canRaiseHand ? (
        <button type="button" onClick={onRaiseHand} disabled={pendingAction === "raise"} style={controlButtonStyle(handRaised ? "primary" : "ghost")}>
          <Hand size={16} />
          <span>Raise hand</span>
        </button>
      ) : null}
      {!isEnded && canUseCamera ? (
        <button
          type="button"
          onClick={() => onToggleCamera(!isCameraOn)}
          disabled={pendingAction === "camera"}
          style={controlButtonStyle(isCameraOn ? "ghost" : "primary")}
        >
          {isCameraOn ? <VideoOff size={16} /> : <Video size={16} />}
          <span>{isCameraOn ? "Stop video" : "Start video"}</span>
        </button>
      ) : null}
      {!isEnded && (currentUserRole === "host" || currentUserRole === "speaker") ? (
        <button type="button" onClick={onMuteSelf} disabled={pendingAction === "mute"} style={controlButtonStyle("ghost")}>
          <MicOff size={16} />
          <span>Mute</span>
        </button>
      ) : null}
      <button type="button" onClick={onReportEvent} disabled={pendingAction === "report"} style={controlButtonStyle("ghost")}>
        <Flag size={16} />
        <span>Report</span>
      </button>
      <button type="button" onClick={onLeave} disabled={pendingAction === "leave"} style={controlButtonStyle("ghost")}>
        <LogOut size={16} />
        <span>Leave quietly</span>
      </button>
      {!isEnded && isHost ? (
        <button type="button" onClick={onEnd} disabled={pendingAction === "end"} style={controlButtonStyle("danger")}>
          <Power size={16} />
          <span>End Event</span>
        </button>
      ) : null}
    </div>
  )
}

function controlButtonStyle(tone: "primary" | "ghost" | "danger") {
  return {
    minHeight: 38,
    borderRadius: "999px",
    border: tone === "primary" ? "none" : "1px solid var(--ui-border-stronger)",
    background:
      tone === "primary"
        ? "var(--ui-primary)"
        : tone === "danger"
          ? "rgba(224, 36, 94, 0.14)"
          : "transparent",
    color: tone === "primary" ? "#fff" : tone === "danger" ? "var(--ui-danger)" : "var(--ui-text)",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "8px",
    padding: "0 13px",
    fontFamily: "var(--font-sans)",
    fontSize: "12px",
    fontWeight: 850,
    cursor: "pointer",
    opacity: 1,
    whiteSpace: "nowrap",
  } as const
}
