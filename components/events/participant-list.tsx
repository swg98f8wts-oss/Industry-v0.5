"use client"

import { Flag, MicOff, UserMinus, UserPlus, VideoOff } from "lucide-react"

import UserAvatar from "@/components/user-avatar"
import type { EventParticipant, EventRole, EventType } from "@/lib/events/types"

type ParticipantListLabels = {
  title: string
  empty: string
  host: string
  speaker: string
  listener: string
  hand: string
  micMuted: string
  micUnmuted: string
  video: string
  cameraOn: string
  cameraOff: string
  makeSpeaker: string
  moveToListeners: string
  mute: string
  disableVideo: string
  report: string
}

function roleLabel(role: EventRole, labels: ParticipantListLabels) {
  if (role === "host") return labels.host
  if (role === "speaker") return labels.speaker
  return labels.listener
}

function micStatusLabel(status: EventParticipant["mic_status"], labels: ParticipantListLabels) {
  return status === "muted" ? labels.micMuted : labels.micUnmuted
}

function cameraStatusLabel(status: EventParticipant["camera_status"], labels: ParticipantListLabels) {
  return status === "on" ? labels.cameraOn : labels.cameraOff
}

export default function ParticipantList({
  labels,
  participants,
  currentUserRole,
  eventType,
  onPromote,
  onDemote,
  onMute,
  onDisableCamera,
  onReport,
}: {
  labels: ParticipantListLabels
  participants: EventParticipant[]
  currentUserRole: EventRole | null
  eventType: EventType
  onPromote: (userId: string) => void
  onDemote: (userId: string) => void
  onMute: (userId: string) => void
  onDisableCamera: (userId: string) => void
  onReport: (userId: string) => void
}) {
  const isHost = currentUserRole === "host"

  return (
    <div style={{ display: "grid", gap: "10px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
        <div style={{ fontSize: "13px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)" }}>
          {labels.title}
        </div>
        <div style={{ fontSize: "12px", color: "var(--ui-muted-2)", fontFamily: "var(--font-mono)" }}>
          {participants.length}
        </div>
      </div>

      {participants.length === 0 ? (
        <div style={{ color: "var(--ui-muted-2)", fontSize: "13px", padding: "10px 0" }}>
          {labels.empty}
        </div>
      ) : (
        <div style={{ display: "grid", gap: "8px" }}>
          {participants.map((participant) => {
            const canPromote = isHost && participant.role === "listener"
            const canDemote = isHost && participant.role === "speaker"
            const canModerateSpeaker = isHost && participant.role === "speaker"

            return (
              <div
                key={participant.id}
                style={{
                  display: "grid",
                  gridTemplateColumns: "minmax(0, 1fr) auto",
                  gap: "10px",
                  alignItems: "center",
                  padding: "10px",
                  borderRadius: "16px",
                  background: participant.hand_raised
                    ? "rgba(29, 155, 240, 0.10)"
                    : "var(--ui-surface-1)",
                  border: participant.hand_raised
                    ? "1px solid rgba(29, 155, 240, 0.24)"
                    : "1px solid var(--ui-border-subtle)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                  <UserAvatar
                    src={participant.user.avatar_url}
                    initials={participant.user.avatar_initials}
                    color={participant.user.avatar_color}
                    size={34}
                    alt={participant.user.display_name}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", gap: "8px", alignItems: "center", minWidth: 0 }}>
                      <span style={{ color: "var(--ui-text)", fontSize: "13px", fontWeight: 780, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {participant.user.display_name}
                      </span>
                      {participant.hand_raised ? (
                        <span style={{ color: "var(--ui-primary)", fontSize: "11px", fontWeight: 850, flexShrink: 0 }}>
                          {labels.hand}
                        </span>
                      ) : null}
                    </div>
                    <div style={{ color: "var(--ui-muted)", fontFamily: "var(--font-mono)", fontSize: "11px" }}>
                      {roleLabel(participant.role, labels)} · {micStatusLabel(participant.mic_status, labels)}
                      {eventType === "video" && participant.role !== "listener"
                        ? ` · ${labels.video} ${cameraStatusLabel(participant.camera_status, labels)}`
                        : ""}
                    </div>
                  </div>
                </div>

                <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                  {canPromote ? (
                    <button type="button" title={labels.makeSpeaker} aria-label={labels.makeSpeaker} onClick={() => onPromote(participant.user_id)} style={iconButtonStyle}>
                      <UserPlus size={15} />
                    </button>
                  ) : null}
                  {canDemote ? (
                    <button type="button" title={labels.moveToListeners} aria-label={labels.moveToListeners} onClick={() => onDemote(participant.user_id)} style={iconButtonStyle}>
                      <UserMinus size={15} />
                    </button>
                  ) : null}
                  {canModerateSpeaker ? (
                    <button type="button" title={labels.mute} aria-label={labels.mute} onClick={() => onMute(participant.user_id)} style={iconButtonStyle}>
                      <MicOff size={15} />
                    </button>
                  ) : null}
                  {canModerateSpeaker && eventType === "video" ? (
                    <button type="button" title={labels.disableVideo} aria-label={labels.disableVideo} onClick={() => onDisableCamera(participant.user_id)} style={iconButtonStyle}>
                      <VideoOff size={15} />
                    </button>
                  ) : null}
                  <button type="button" title={labels.report} aria-label={labels.report} onClick={() => onReport(participant.user_id)} style={iconButtonStyle}>
                    <Flag size={15} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

const iconButtonStyle = {
  width: 32,
  height: 32,
  borderRadius: "999px",
  border: "1px solid var(--ui-border-stronger)",
  background: "transparent",
  color: "var(--ui-text)",
  display: "inline-grid",
  placeItems: "center",
  cursor: "pointer",
} as const
