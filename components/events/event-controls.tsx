"use client"

import { Flag, Hand, Link2, LogOut, Mic, MicOff, Power, Video, VideoOff } from "lucide-react"

import { APP_SHELL_BOTTOM_OFFSET } from "@/components/app/shared"
import type { Event as LiveEvent, EventParticipant, EventRole } from "@/lib/events/types"

export default function EventControls({
  event,
  currentUserRole,
  currentParticipant,
  pendingAction,
  labels,
  onRaiseHand,
  onLeave,
  onEnd,
  onCopyInvite,
  inviteCopied,
  onToggleCamera,
  onToggleMicrophone,
  onReportEvent,
  mediaControlsDisabled,
  mediaControlsDisabledReason,
}: {
  event: LiveEvent
  currentUserRole: EventRole | null
  currentParticipant: EventParticipant | null
  pendingAction?: string | null
  labels: {
    raiseHand: string
    startVideo: string
    stopVideo: string
    mute: string
    unmute: string
    report: string
    leaveQuietly: string
    copied: string
    invite: string
    endEvent: string
  }
  onRaiseHand: () => void
  onLeave: () => void
  onEnd: () => void
  onCopyInvite?: () => void
  inviteCopied?: boolean
  onToggleCamera: (enabled: boolean) => void
  onToggleMicrophone: (enabled: boolean) => void
  onReportEvent: () => void
  mediaControlsDisabled?: boolean
  mediaControlsDisabledReason?: string | null
}) {
  const isHost = currentUserRole === "host"
  const canUseCamera = event.event_type === "video" && (currentUserRole === "host" || currentUserRole === "speaker")
  const isCameraOn = currentParticipant?.camera_status === "on"
  const canUseMicrophone = currentUserRole === "host" || currentUserRole === "speaker"
  const isMicrophoneOn = currentParticipant?.mic_status === "unmuted"
  const canRaiseHand = currentUserRole === "listener"
  const handRaised = Boolean(currentParticipant?.hand_raised)
  const isEnded = event.status === "ended"

  return (
    <div
      style={{
        position: "fixed",
        bottom: APP_SHELL_BOTTOM_OFFSET,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 540,
        width: "100%",
        maxWidth: "760px",
        boxSizing: "border-box",
        maxHeight: "min(38dvh, 220px)",
        overflowY: "auto",
        overflowX: "hidden",
        overscrollBehavior: "contain",
        WebkitOverflowScrolling: "touch",
        display: "flex",
        gap: "8px",
        flexWrap: "wrap",
        alignItems: "center",
        alignContent: "flex-start",
        flexShrink: 0,
        padding: "12px 16px",
        borderTop: "1px solid var(--ui-border)",
        background: "var(--ui-bg-glass)",
        backdropFilter: "blur(18px)",
        boxShadow: "0 -12px 30px rgba(0, 0, 0, 0.22)",
      }}
    >
      {!isEnded && canRaiseHand ? (
        <button type="button" onClick={onRaiseHand} disabled={pendingAction === "raise"} style={controlButtonStyle(handRaised ? "primary" : "ghost")}>
          <Hand size={16} />
          <span>{labels.raiseHand}</span>
        </button>
      ) : null}
      {!isEnded && canUseCamera ? (
        <button
          type="button"
          onClick={() => onToggleCamera(!isCameraOn)}
          disabled={pendingAction === "camera" || mediaControlsDisabled}
          style={controlButtonStyle(isCameraOn ? "ghost" : "primary")}
          title={mediaControlsDisabled ? mediaControlsDisabledReason ?? undefined : undefined}
        >
          {isCameraOn ? <VideoOff size={16} /> : <Video size={16} />}
          <span>{isCameraOn ? labels.stopVideo : labels.startVideo}</span>
        </button>
      ) : null}
      {!isEnded && canUseMicrophone ? (
        <button
          type="button"
          onClick={() => onToggleMicrophone(!isMicrophoneOn)}
          disabled={pendingAction === "mute" || mediaControlsDisabled}
          style={controlButtonStyle(isMicrophoneOn ? "ghost" : "primary")}
          title={mediaControlsDisabled ? mediaControlsDisabledReason ?? undefined : undefined}
        >
          {isMicrophoneOn ? <MicOff size={16} /> : <Mic size={16} />}
          <span>{isMicrophoneOn ? labels.mute : labels.unmute}</span>
        </button>
      ) : null}
      <button type="button" onClick={onReportEvent} disabled={pendingAction === "report"} style={controlButtonStyle("ghost")}>
        <Flag size={16} />
        <span>{labels.report}</span>
      </button>
      <button type="button" onClick={onLeave} disabled={pendingAction === "leave"} style={controlButtonStyle("ghost")}>
        <LogOut size={16} />
        <span>{labels.leaveQuietly}</span>
      </button>
      {!isEnded && isHost && event.visibility === "private" && onCopyInvite ? (
        <button type="button" onClick={onCopyInvite} disabled={pendingAction === "invite"} style={controlButtonStyle(inviteCopied ? "success" : "ghost")}>
          <Link2 size={16} />
          <span>{inviteCopied ? labels.copied : labels.invite}</span>
        </button>
      ) : null}
      {!isEnded && isHost ? (
        <button type="button" onClick={onEnd} disabled={pendingAction === "end"} style={controlButtonStyle("danger")}>
          <Power size={16} />
          <span>{labels.endEvent}</span>
        </button>
      ) : null}
    </div>
  )
}

function controlButtonStyle(tone: "primary" | "ghost" | "danger" | "success") {
  return {
    minHeight: 38,
    borderRadius: "999px",
    border: tone === "primary" ? "none" : "1px solid var(--ui-border-stronger)",
    background:
      tone === "primary"
        ? "var(--ui-primary)"
        : tone === "success"
          ? "rgba(0, 186, 124, 0.18)"
        : tone === "danger"
          ? "rgba(224, 36, 94, 0.14)"
          : "transparent",
    color: tone === "primary" ? "#fff" : tone === "success" ? "#00ba7c" : tone === "danger" ? "var(--ui-danger)" : "var(--ui-text)",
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
