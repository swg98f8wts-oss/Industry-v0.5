"use client"

import { useEffect, useMemo, useState } from "react"
import { Headphones, Video, X } from "lucide-react"
import useSWR from "swr"

import EventControls from "@/components/events/event-controls"
import ParticipantList from "@/components/events/participant-list"
import VideoGrid from "@/components/events/video-grid"
import type {
  Event as LiveEvent,
  EventParticipant,
  EventRole,
  ParticipantPermissions,
} from "@/lib/events/types"

type RoomResponse = {
  event: LiveEvent
  participants: EventParticipant[]
  currentUserId: string | null
  currentUserRole: EventRole | null
  currentUserPermissions: ParticipantPermissions | null
}

async function fetcher(url: string) {
  const response = await fetch(url)
  const data = await response.json().catch(() => null)

  if (!response.ok) {
    throw new Error(data?.error || `Request failed with status ${response.status}`)
  }

  return data
}

export default function EventRoomModal({
  eventId,
  onClose,
  onEventsChange,
}: {
  eventId: string
  onClose: () => void
  onEventsChange: () => void
}) {
  const [pendingAction, setPendingAction] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const {
    data,
    error: roomError,
    isLoading,
    mutate,
  } = useSWR<RoomResponse>(`/api/events/${eventId}`, fetcher, {
    refreshInterval: 4000,
    revalidateOnFocus: true,
  })

  useEffect(() => {
    if (typeof document === "undefined") {
      return
    }

    const previousBodyOverflow = document.body.style.overflow
    const previousHtmlOverflow = document.documentElement.style.overflow
    document.body.style.overflow = "hidden"
    document.documentElement.style.overflow = "hidden"

    return () => {
      document.body.style.overflow = previousBodyOverflow
      document.documentElement.style.overflow = previousHtmlOverflow
    }
  }, [])

  const event = data?.event ?? null
  const currentUserRole = data?.currentUserRole ?? null
  const participants = useMemo(() => data?.participants ?? [], [data?.participants])
  const speakers = useMemo(
    () => participants.filter((participant) => participant.role === "host" || participant.role === "speaker"),
    [participants],
  )
  const listeners = useMemo(
    () => participants.filter((participant) => participant.role === "listener"),
    [participants],
  )
  const currentParticipant = useMemo(
    () => participants.find((participant) => participant.user_id === data?.currentUserId) ?? null,
    [data?.currentUserId, participants],
  )

  const postAction = async (action: string, body?: Record<string, unknown>, pendingKey = action) => {
    setPendingAction(pendingKey)
    setError(null)

    try {
      const response = await fetch(`/api/events/${eventId}/${action}`, {
        method: "POST",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      })
      const payload = await response.json().catch(() => null)

      if (!response.ok) {
        throw new Error(payload?.error || "Action failed")
      }

      await mutate()
      onEventsChange()
      return true
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Action failed")
      return false
    } finally {
      setPendingAction(null)
    }
  }

  const reportEvent = () => {
    if (typeof window === "undefined") {
      return
    }

    const reason = window.prompt("Reason")
    if (!reason?.trim()) {
      return
    }

    void postAction("report", { reason: reason.trim() }, "report")
  }

  const reportParticipant = (targetUserId: string) => {
    if (typeof window === "undefined") {
      return
    }

    const reason = window.prompt("Reason")
    if (!reason?.trim()) {
      return
    }

    void postAction("report", { reason: reason.trim(), targetUserId }, "report")
  }

  const leaveRoom = async () => {
    const success = await postAction("leave", undefined, "leave")
    if (success) {
      onClose()
    }
  }

  const endEvent = () => {
    if (typeof window !== "undefined" && !window.confirm("End Event?")) {
      return
    }

    void postAction("end", undefined, "end")
  }

  return (
    <div
      data-disable-pull-to-refresh="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 510,
        background: "var(--ui-bg)",
        color: "var(--ui-text)",
        fontFamily: "var(--font-sans)",
        overflowY: "auto",
      }}
    >
      <div style={{ minHeight: "100dvh", maxWidth: "760px", margin: "0 auto", display: "flex", flexDirection: "column" }}>
        <div
          style={{
            position: "sticky",
            top: 0,
            zIndex: 20,
            background: "var(--ui-bg-glass)",
            backdropFilter: "blur(18px)",
            borderBottom: "1px solid var(--ui-border)",
            padding: "max(12px, env(safe-area-inset-top)) 16px 12px",
            display: "flex",
            alignItems: "center",
            gap: "10px",
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              width: 34,
              height: 34,
              borderRadius: "50%",
              border: "none",
              background: "var(--ui-surface)",
              color: "var(--ui-text)",
              display: "grid",
              placeItems: "center",
              cursor: "pointer",
            }}
            aria-label="Close"
          >
            <X size={17} />
          </button>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: "14px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)" }}>
              Events
            </div>
            <div style={{ fontSize: "16px", fontWeight: 850, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {event?.title || "Event"}
            </div>
          </div>
          {event ? (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                minHeight: 30,
                padding: "0 10px",
                borderRadius: "999px",
                border: "1px solid var(--ui-border-stronger)",
                color: "var(--ui-text)",
                fontSize: "12px",
                fontWeight: 800,
              }}
            >
              {event.event_type === "video" ? <Video size={14} /> : <Headphones size={14} />}
              {event.event_type === "video" ? "Video" : "Audio"}
            </span>
          ) : null}
        </div>

        <div style={{ flex: 1, padding: "16px", paddingBottom: "max(24px, env(safe-area-inset-bottom))", display: "grid", gap: "16px", alignContent: "start" }}>
          {isLoading ? (
            <div style={{ padding: "52px 16px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "14px" }}>
              Loading...
            </div>
          ) : roomError || !event ? (
            <div style={{ padding: "52px 16px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "14px" }}>
              Could not load event.
            </div>
          ) : (
            <>
              <div
                style={{
                  border: "1px solid var(--ui-border)",
                  borderRadius: "22px",
                  background: "var(--ui-panel)",
                  padding: "16px",
                  display: "grid",
                  gap: "12px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "7px",
                      minHeight: 28,
                      padding: "0 10px",
                      borderRadius: "999px",
                      color: event.status === "live" ? "var(--ui-primary)" : "var(--ui-muted)",
                      background: event.status === "live" ? "rgba(29, 155, 240, 0.14)" : "var(--ui-surface)",
                      fontFamily: "var(--font-mono)",
                      fontSize: "11px",
                      fontWeight: 850,
                    }}
                  >
                    <span
                      aria-hidden
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: "50%",
                        background: event.status === "live" ? "var(--ui-primary)" : "var(--ui-muted)",
                        boxShadow: event.status === "live" ? "0 0 14px var(--ui-primary-shadow)" : "none",
                      }}
                    />
                    {event.status === "live" ? "Live now" : "Ended"}
                  </span>
                  <span style={{ color: "var(--ui-muted)", fontSize: "12px", fontFamily: "var(--font-mono)" }}>
                    host @{event.host.username}
                  </span>
                </div>
                <div style={{ fontSize: "24px", lineHeight: 1.06, fontWeight: 900, overflowWrap: "anywhere" }}>
                  {event.title}
                </div>
                {event.description ? (
                  <div style={{ color: "var(--ui-muted-strong)", fontSize: "14px", lineHeight: 1.5 }}>
                    {event.description}
                  </div>
                ) : null}
                <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", color: "var(--ui-muted)", fontFamily: "var(--font-mono)", fontSize: "12px" }}>
                  <span>{speakers.length} speakers</span>
                  <span>{listeners.length} listeners</span>
                </div>
              </div>

              {event.event_type === "video" ? (
                <VideoGrid speakers={speakers} />
              ) : null}

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "14px" }}>
                <div style={panelStyle}>
                  <ParticipantList
                    title="speakers"
                    participants={speakers}
                    currentUserRole={currentUserRole}
                    eventType={event.event_type}
                    onPromote={(targetUserId) => { void postAction("promote", { targetUserId }, "promote") }}
                    onDemote={(targetUserId) => { void postAction("demote", { targetUserId }, "demote") }}
                    onMute={(targetUserId) => { void postAction("mute", { targetUserId }, "mute") }}
                    onDisableCamera={(targetUserId) => { void postAction("disable-camera", { targetUserId }, "disable-camera") }}
                    onReport={reportParticipant}
                  />
                </div>
                <div style={panelStyle}>
                  <ParticipantList
                    title="listeners"
                    participants={listeners}
                    currentUserRole={currentUserRole}
                    eventType={event.event_type}
                    onPromote={(targetUserId) => { void postAction("promote", { targetUserId }, "promote") }}
                    onDemote={(targetUserId) => { void postAction("demote", { targetUserId }, "demote") }}
                    onMute={(targetUserId) => { void postAction("mute", { targetUserId }, "mute") }}
                    onDisableCamera={(targetUserId) => { void postAction("disable-camera", { targetUserId }, "disable-camera") }}
                    onReport={reportParticipant}
                  />
                </div>
              </div>

              {error ? (
                <div style={{ color: "var(--ui-danger)", fontSize: "13px" }}>
                  {error}
                </div>
              ) : null}

              <EventControls
                event={event}
                currentUserRole={currentUserRole}
                currentParticipant={currentParticipant}
                pendingAction={pendingAction}
                onRaiseHand={() => { void postAction("raise-hand", undefined, "raise") }}
                onLeave={() => { void leaveRoom() }}
                onEnd={endEvent}
                onToggleCamera={(enabled) => { void postAction("camera", { enabled }, "camera") }}
                onMuteSelf={() => { void postAction("mute", undefined, "mute") }}
                onReportEvent={reportEvent}
              />
            </>
          )}
        </div>
      </div>
    </div>
  )
}

const panelStyle = {
  border: "1px solid var(--ui-border)",
  borderRadius: "20px",
  background: "var(--ui-panel)",
  padding: "14px",
} as const
