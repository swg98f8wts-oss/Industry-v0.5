"use client"

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react"
import { Headphones, Mic, MicOff, Radio, Video, Volume2, X } from "lucide-react"
import useSWR from "swr"

import EventControls from "@/components/events/event-controls"
import EventMediaRoom from "@/components/events/event-media-room"
import type { EventMediaController } from "@/components/events/livekit-room"
import type { EventMediaTrack } from "@/components/events/media-track"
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

const roomLabels = {
  en: {
    audio: "Audio",
    video: "Video",
    speakers: "speakers",
    listeners: "listeners",
    speakersTitle: "speakers",
    listenersTitle: "listeners",
    empty: "Empty",
    host: "host",
    speaker: "speaker",
    listener: "listener",
    hand: "hand",
    micMuted: "muted",
    micUnmuted: "live",
    videoLabel: "video",
    cameraOn: "on",
    cameraOff: "off",
    connected: "Connected",
    reconnecting: "Reconnecting...",
    preparingCall: "Preparing call...",
    eventEnded: "Event ended",
    microphoneLive: "Microphone live",
    microphoneMuted: "Microphone muted",
    listening: "Listening",
    enableAudio: "Enable audio",
    raiseHand: "Raise hand",
    startVideo: "Start video",
    stopVideo: "Stop video",
    mute: "Mute",
    unmute: "Unmute",
    report: "Report",
    leaveQuietly: "Leave quietly",
    copied: "Copied",
    invite: "Invite",
    endEvent: "End Event",
    makeSpeaker: "Make speaker",
    moveToListeners: "Move to listeners",
    disableVideo: "Disable video",
  },
  ru: {
    audio: "Аудио",
    video: "Видео",
    speakers: "спикеров",
    listeners: "слушателей",
    speakersTitle: "спикеры",
    listenersTitle: "слушатели",
    empty: "Пусто",
    host: "ведущий",
    speaker: "спикер",
    listener: "слушатель",
    hand: "рука",
    micMuted: "микрофон выкл.",
    micUnmuted: "в эфире",
    videoLabel: "видео",
    cameraOn: "вкл.",
    cameraOff: "выкл.",
    connected: "Подключено",
    reconnecting: "Переподключаем...",
    preparingCall: "Готовим звонок...",
    eventEnded: "Event завершен",
    microphoneLive: "Микрофон включен",
    microphoneMuted: "Микрофон выключен",
    listening: "Слушаете",
    enableAudio: "Включить звук",
    raiseHand: "Поднять руку",
    startVideo: "Включить видео",
    stopVideo: "Остановить видео",
    mute: "Выключить микрофон",
    unmute: "Включить микрофон",
    report: "Пожаловаться",
    leaveQuietly: "Выйти тихо",
    copied: "Скопировано",
    invite: "Пригласить",
    endEvent: "Завершить Event",
    makeSpeaker: "Сделать спикером",
    moveToListeners: "Перевести в слушатели",
    disableVideo: "Отключить видео",
  },
}

type RoomLabels = typeof roomLabels.en

async function fetcher(url: string) {
  const response = await fetch(url)
  const data = await response.json().catch(() => null)

  if (!response.ok) {
    throw new Error(data?.error || `Request failed with status ${response.status}`)
  }

  return data
}

function getLocalMediaUnavailableReason() {
  if (typeof window !== "undefined" && !window.isSecureContext) {
    return "Microphone and camera require HTTPS or localhost."
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    return "Microphone and camera are not available in this browser."
  }

  return null
}

function isRecoverableLiveKitPublishError(message: string) {
  return message.includes("publication of local track timed out")
    || message.includes("Cancelled publication by calling unpublish")
}

export default function EventRoomModal({
  isRussian = false,
  eventId,
  onClose,
  onEventsChange,
}: {
  isRussian?: boolean
  eventId: string
  onClose: () => void
  onEventsChange: () => void
}) {
  const labels = roomLabels[isRussian ? "ru" : "en"]
  const [pendingAction, setPendingAction] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [mediaController, setMediaController] = useState<EventMediaController | null>(null)
  const [mediaStatus, setMediaStatus] = useState<string | null>(null)
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false)
  const [mediaReconnectAttempt, setMediaReconnectAttempt] = useState(0)
  const [mediaUnavailableReason, setMediaUnavailableReason] = useState<string | null>("Checking media devices...")
  const [videoTracks, setVideoTracks] = useState<Map<string, EventMediaTrack>>(new Map())
  const [optimisticHandRaised, setOptimisticHandRaised] = useState<boolean | null>(null)
  const [inviteCopied, setInviteCopied] = useState(false)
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

  useEffect(() => {
    setMediaUnavailableReason(getLocalMediaUnavailableReason())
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
  const effectiveCurrentParticipant = useMemo(() => {
    if (!currentParticipant || optimisticHandRaised === null) {
      return currentParticipant
    }

    return {
      ...currentParticipant,
      hand_raised: optimisticHandRaised,
    }
  }, [currentParticipant, optimisticHandRaised])

  useEffect(() => {
    setOptimisticHandRaised(null)
  }, [currentParticipant?.hand_raised, currentParticipant?.user_id, eventId])

  useEffect(() => {
    if (!inviteCopied) {
      return
    }

    const timeoutId = window.setTimeout(() => {
      setInviteCopied(false)
    }, 1800)

    return () => {
      window.clearTimeout(timeoutId)
    }
  }, [inviteCopied])
  const mediaSessionKey = useMemo(() => {
    const permissions = data?.currentUserPermissions

    return [
      currentUserRole ?? "anonymous",
      event?.event_type ?? "unknown",
      permissions?.canPublishAudio ? "audio-publish" : "audio-subscribe",
      permissions?.canPublishVideo ? "video-publish" : "video-subscribe",
      permissions?.canPublishData ? "data-publish" : "data-subscribe",
      permissions?.canSubscribe ? "can-subscribe" : "no-subscribe",
    ].join(":")
  }, [currentUserRole, data?.currentUserPermissions, event?.event_type])
  const liveKitSessionKey = useMemo(
    () => `${mediaSessionKey}:reconnect-${mediaReconnectAttempt}`,
    [mediaReconnectAttempt, mediaSessionKey],
  )
  const mediaControlsDisabledReason = mediaUnavailableReason
    ?? (mediaController && mediaController.mediaSessionKey !== liveKitSessionKey
      ? "Updating call permissions..."
      : null)
    ?? (!mediaController && event?.status === "live" ? "Connecting to call controls..." : null)

  const syncLocalMediaState = useCallback(async (state: { cameraEnabled?: boolean; microphoneEnabled?: boolean }) => {
    const requests: Promise<Response>[] = []

    if (typeof state.microphoneEnabled === "boolean") {
      requests.push(fetch(`/api/events/${eventId}/mute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ muted: !state.microphoneEnabled }),
      }))
    }

    if (typeof state.cameraEnabled === "boolean") {
      requests.push(fetch(`/api/events/${eventId}/camera`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: state.cameraEnabled }),
      }))
    }

    if (requests.length === 0) {
      return
    }

    try {
      const responses = await Promise.all(requests)
      const failedResponse = responses.find((response) => !response.ok)
      if (failedResponse) {
        const payload = await failedResponse.json().catch(() => null)
        throw new Error(payload?.error || "Could not update media state")
      }

      await mutate()
      onEventsChange()
    } catch (mediaError) {
      setError(mediaError instanceof Error ? mediaError.message : "Could not update media state")
    }
  }, [eventId, mutate, onEventsChange])

  const handleLocalMediaError = useCallback((mediaError: unknown, fallbackMessage: string) => {
    const message = mediaError instanceof Error ? mediaError.message : fallbackMessage

    if (isRecoverableLiveKitPublishError(message)) {
      setMediaController(null)
      setMediaStatus("Reconnecting...")
      setMediaReconnectAttempt((attempt) => attempt + 1)
    }

    setError(message)
  }, [])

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

  const disconnectMedia = useCallback(async () => {
    await mediaController?.disconnect()
  }, [mediaController])

  const closeRoom = useCallback(async () => {
    if (event?.status === "live" && currentParticipant?.left_at === null) {
      await fetch(`/api/events/${eventId}/leave`, { method: "POST" }).catch(() => {})
    }

    await mediaController?.disconnect()
    onEventsChange()
    onClose()
  }, [currentParticipant?.left_at, event?.status, eventId, mediaController, onClose, onEventsChange])

  const leaveRoom = async () => {
    const success = await postAction("leave", undefined, "leave")
    if (success) {
      await disconnectMedia()
      onClose()
    }
  }

  const enableAudioPlayback = async () => {
    if (!mediaController) {
      setError("Call controls are still connecting. Try again in a moment.")
      return
    }

    setPendingAction("audio-playback")
    setError(null)

    try {
      await mediaController.startAudio()
      setAudioPlaybackBlocked(false)
    } catch (audioError) {
      setError(audioError instanceof Error ? audioError.message : "Could not enable audio playback")
    } finally {
      setPendingAction(null)
    }
  }

  const copyInviteLink = () => {
    if (typeof window === "undefined") {
      return
    }

    setPendingAction("invite")
    setError(null)

    void (async () => {
      try {
        const response = await fetch(`/api/events/${eventId}/invite`, { method: "POST" })
        const payload = await response.json().catch(() => null)
        const inviteUrl = typeof payload?.inviteUrl === "string" ? payload.inviteUrl : ""

        if (!response.ok || !inviteUrl) {
          throw new Error(payload?.error || "Could not create invite link")
        }

        try {
          if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(inviteUrl)
          } else {
            throw new Error("Clipboard unavailable")
          }
        } catch {
          window.prompt("Invite link", inviteUrl)
        }

        setInviteCopied(true)
      } catch (inviteError) {
        setError(inviteError instanceof Error ? inviteError.message : "Could not create invite link")
      } finally {
        setPendingAction(null)
      }
    })()
  }

  const endEvent = () => {
    if (typeof window !== "undefined" && !window.confirm("End Event?")) {
      return
    }

    void (async () => {
      const success = await postAction("end", undefined, "end")
      if (success) {
        await disconnectMedia()
        onClose()
      }
    })()
  }

  const raiseHand = async () => {
    const nextHandRaised = !(optimisticHandRaised ?? currentParticipant?.hand_raised ?? false)
    setOptimisticHandRaised(nextHandRaised)

    const success = await postAction("raise-hand", undefined, "raise")
    if (!success) {
      setOptimisticHandRaised(null)
    }
  }

  const toggleLocalCamera = async (enabled: boolean) => {
    if (!mediaController) {
      setError("Call controls are still connecting. Try again in a moment.")
      return
    }

    if (mediaControlsDisabledReason) {
      setError(mediaControlsDisabledReason)
      return
    }

    setPendingAction("camera")
    setError(null)

    try {
      await mediaController.startAudio().catch(() => {})
      await mediaController.setCameraEnabled(enabled)
      await syncLocalMediaState({ cameraEnabled: enabled })
    } catch (cameraError) {
      handleLocalMediaError(cameraError, "Could not update camera")
    } finally {
      setPendingAction(null)
    }
  }

  const toggleLocalMicrophone = async (enabled: boolean) => {
    if (!mediaController) {
      setError("Call controls are still connecting. Try again in a moment.")
      return
    }

    if (mediaControlsDisabledReason) {
      setError(mediaControlsDisabledReason)
      return
    }

    setPendingAction("mute")
    setError(null)

    try {
      await mediaController.startAudio().catch(() => {})
      await mediaController.setMicrophoneEnabled(enabled)
      await syncLocalMediaState({ microphoneEnabled: enabled })
    } catch (microphoneError) {
      handleLocalMediaError(microphoneError, "Could not update microphone")
    } finally {
      setPendingAction(null)
    }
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
        height: "100dvh",
        overflow: "hidden",
      }}
    >
      <div style={{ height: "100%", maxWidth: "760px", margin: "0 auto", display: "flex", flexDirection: "column", minHeight: 0 }}>
        <div
          style={{
            position: "sticky",
            top: 0,
            zIndex: 20,
            flexShrink: 0,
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
            onClick={() => { void closeRoom() }}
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
              {event.event_type === "video" ? labels.video : labels.audio}
            </span>
          ) : null}
        </div>

        <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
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
                  flex: 1,
                  minHeight: 0,
                  overflowY: "auto",
                  overscrollBehaviorY: "contain",
                  WebkitOverflowScrolling: "touch",
                  padding: "16px",
                  paddingBottom: "max(356px, calc(320px + env(safe-area-inset-bottom)))",
                  display: "grid",
                  gap: "16px",
                  alignContent: "start",
                }}
              >
                <EventMediaRoom
                  eventId={eventId}
                  mediaSessionKey={liveKitSessionKey}
                  active={event.status === "live"}
                  onControllerChange={setMediaController}
                  onError={setError}
                  onStatusChange={setMediaStatus}
                  onAudioPlaybackBlockedChange={setAudioPlaybackBlocked}
                  onVideoTracksChange={setVideoTracks}
                />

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
                  <span>{speakers.length} {labels.speakers}</span>
                  <span>{listeners.length} {labels.listeners}</span>
                </div>
              </div>

              <CallStatusPanel
                labels={labels}
                eventStatus={event.status}
                mediaStatus={mediaStatus}
                currentParticipant={currentParticipant}
                mediaControlsDisabledReason={mediaControlsDisabledReason}
                audioPlaybackBlocked={audioPlaybackBlocked}
                pendingAction={pendingAction}
                onEnableAudioPlayback={enableAudioPlayback}
              />

              {event.event_type === "video" ? (
                <VideoGrid speakers={speakers} videoTracks={videoTracks} />
              ) : null}

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "14px" }}>
                <div style={panelStyle}>
                  <ParticipantList
                    labels={{
                      title: labels.speakersTitle,
                      empty: labels.empty,
                      host: labels.host,
                      speaker: labels.speaker,
                      listener: labels.listener,
                      hand: labels.hand,
                      micMuted: labels.micMuted,
                      micUnmuted: labels.micUnmuted,
                      video: labels.videoLabel,
                      cameraOn: labels.cameraOn,
                      cameraOff: labels.cameraOff,
                      makeSpeaker: labels.makeSpeaker,
                      moveToListeners: labels.moveToListeners,
                      mute: labels.mute,
                      disableVideo: labels.disableVideo,
                      report: labels.report,
                    }}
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
                    labels={{
                      title: labels.listenersTitle,
                      empty: labels.empty,
                      host: labels.host,
                      speaker: labels.speaker,
                      listener: labels.listener,
                      hand: labels.hand,
                      micMuted: labels.micMuted,
                      micUnmuted: labels.micUnmuted,
                      video: labels.videoLabel,
                      cameraOn: labels.cameraOn,
                      cameraOff: labels.cameraOff,
                      makeSpeaker: labels.makeSpeaker,
                      moveToListeners: labels.moveToListeners,
                      mute: labels.mute,
                      disableVideo: labels.disableVideo,
                      report: labels.report,
                    }}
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
              </div>

              <EventControls
                event={event}
                currentUserRole={currentUserRole}
                currentParticipant={effectiveCurrentParticipant}
                pendingAction={pendingAction}
                labels={{
                  raiseHand: labels.raiseHand,
                  startVideo: labels.startVideo,
                  stopVideo: labels.stopVideo,
                  mute: labels.mute,
                  unmute: labels.unmute,
                  report: labels.report,
                  leaveQuietly: labels.leaveQuietly,
                  copied: labels.copied,
                  invite: labels.invite,
                  endEvent: labels.endEvent,
                }}
                onRaiseHand={() => { void raiseHand() }}
                onLeave={() => { void leaveRoom() }}
                onEnd={endEvent}
                onCopyInvite={copyInviteLink}
                inviteCopied={inviteCopied}
                onToggleCamera={(enabled) => { void toggleLocalCamera(enabled) }}
                onToggleMicrophone={(enabled) => { void toggleLocalMicrophone(enabled) }}
                onReportEvent={reportEvent}
                mediaControlsDisabled={Boolean(mediaControlsDisabledReason)}
                mediaControlsDisabledReason={mediaControlsDisabledReason}
              />
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function CallStatusPanel({
  labels,
  eventStatus,
  mediaStatus,
  currentParticipant,
  mediaControlsDisabledReason,
  audioPlaybackBlocked,
  pendingAction,
  onEnableAudioPlayback,
}: {
  labels: RoomLabels
  eventStatus: LiveEvent["status"]
  mediaStatus: string | null
  currentParticipant: EventParticipant | null
  mediaControlsDisabledReason: string | null
  audioPlaybackBlocked: boolean
  pendingAction: string | null
  onEnableAudioPlayback: () => void
}) {
  const rawCallLabel = eventStatus === "live" ? mediaStatus ?? "Preparing call..." : "Event ended"
  const callLabel = rawCallLabel === "Connected"
    ? labels.connected
    : rawCallLabel === "Reconnecting..."
      ? labels.reconnecting
      : rawCallLabel === "Preparing call..."
        ? labels.preparingCall
        : rawCallLabel === "Event ended"
          ? labels.eventEnded
          : rawCallLabel
  const isMicLive = currentParticipant?.mic_status === "unmuted"
  const micLabel = currentParticipant
    ? isMicLive
      ? labels.microphoneLive
      : labels.microphoneMuted
    : labels.listening

  return (
    <div
      style={{
        border: "1px solid var(--ui-border)",
        borderRadius: "18px",
        background: "var(--ui-panel)",
        padding: "12px",
        display: "grid",
        gap: "10px",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
        <StatusPill
          icon={<Radio size={14} />}
          label={callLabel}
          tone={rawCallLabel === "Connected" ? "live" : "muted"}
        />
        <StatusPill
          icon={isMicLive ? <Mic size={14} /> : <MicOff size={14} />}
          label={micLabel}
          tone={isMicLive ? "live" : "muted"}
        />
        {eventStatus === "live" && audioPlaybackBlocked ? (
          <button
            type="button"
            onClick={onEnableAudioPlayback}
            disabled={pendingAction === "audio-playback"}
            style={{
              minHeight: 28,
              borderRadius: "999px",
              border: "none",
              background: "var(--ui-primary)",
              color: "#fff",
              display: "inline-flex",
              alignItems: "center",
              gap: "7px",
              padding: "0 10px",
              fontFamily: "var(--font-mono)",
              fontSize: "11px",
              fontWeight: 850,
              cursor: "pointer",
            }}
          >
            <Volume2 size={14} />
            {labels.enableAudio}
          </button>
        ) : null}
      </div>
      {mediaControlsDisabledReason ? (
        <div style={{ color: "var(--ui-muted)", fontSize: "12px", lineHeight: 1.45 }}>
          {mediaControlsDisabledReason}
        </div>
      ) : null}
    </div>
  )
}

function StatusPill({
  icon,
  label,
  tone,
}: {
  icon: ReactNode
  label: string
  tone: "live" | "muted"
}) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "7px",
        minHeight: 28,
        padding: "0 10px",
        borderRadius: "999px",
        background: tone === "live" ? "rgba(29, 155, 240, 0.14)" : "var(--ui-surface)",
        color: tone === "live" ? "var(--ui-primary)" : "var(--ui-muted-strong)",
        fontFamily: "var(--font-mono)",
        fontSize: "11px",
        fontWeight: 850,
      }}
    >
      {icon}
      {label}
    </span>
  )
}

const panelStyle = {
  border: "1px solid var(--ui-border)",
  borderRadius: "20px",
  background: "var(--ui-panel)",
  padding: "14px",
} as const
