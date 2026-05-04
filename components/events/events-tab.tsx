"use client"

import { useCallback, useState } from "react"
import { LockKeyhole, Plus, X } from "lucide-react"
import { createPortal } from "react-dom"
import useSWR from "swr"

import CreateEventModal from "@/components/events/create-event-modal"
import EventCard from "@/components/events/event-card"
import EventRoomModal from "@/components/events/event-room-modal"
import type { Event as LiveEvent, EventType, EventVisibility } from "@/lib/events/types"

type EventsFilter = "all" | EventType

type EventsResponse = {
  events: LiveEvent[]
}

type InviteResponse = {
  event: LiveEvent
}

type EventLabels = {
  liveNow: string
  events: string
  createEvent: string
  createEventModal: string
  all: string
  audio: string
  video: string
  couldNotLoadEvents: string
  noEvents: string
  couldNotJoinEvent: string
  couldNotCreateEvent: string
  titleRequired: string
  titlePlaceholder: string
  descriptionPlaceholder: string
  eventType: string
  visibility: string
  visibilityPublic: string
  visibilityFollowers: string
  visibilityPrivate: string
  invalidInvite: string
  eventInvitation: string
  privateInvite: string
  closeInvitation: string
  loading: string
  eventUnavailable: string
  acceptInvite: string
  join: string
  speakers: string
  listeners: string
}

const eventLabels = {
  en: {
    liveNow: "Live now",
    events: "Events",
    createEvent: "Create Event",
    createEventModal: "Create Event",
    all: "All",
    audio: "Audio",
    video: "Video",
    couldNotLoadEvents: "Could not load events.",
    noEvents: "No live events yet. Create the first discussion.",
    couldNotJoinEvent: "Could not join event",
    couldNotCreateEvent: "Could not create event",
    titleRequired: "Title is required",
    titlePlaceholder: "title",
    descriptionPlaceholder: "description",
    eventType: "event_type",
    visibility: "visibility",
    visibilityPublic: "public",
    visibilityFollowers: "followers",
    visibilityPrivate: "private",
    invalidInvite: "Invite link is invalid.",
    eventInvitation: "Event invitation",
    privateInvite: "You were invited to a private Event",
    closeInvitation: "Close invitation",
    loading: "Loading...",
    eventUnavailable: "Event unavailable.",
    acceptInvite: "Accept invitation",
    join: "Join",
    speakers: "speakers",
    listeners: "listeners",
  },
  ru: {
    liveNow: "Live now",
    events: "Events",
    createEvent: "Создать Event",
    createEventModal: "Создать Event",
    all: "Все",
    audio: "Аудио",
    video: "Видео",
    couldNotLoadEvents: "Не удалось загрузить события.",
    noEvents: "Пока нет live-событий. Создайте первое обсуждение.",
    couldNotJoinEvent: "Не удалось присоединиться к событию",
    couldNotCreateEvent: "Не удалось создать событие",
    titleRequired: "Укажите название",
    titlePlaceholder: "название",
    descriptionPlaceholder: "описание",
    eventType: "тип события",
    visibility: "доступ",
    visibilityPublic: "публичное",
    visibilityFollowers: "подписчики",
    visibilityPrivate: "закрытое",
    invalidInvite: "Ссылка-приглашение недействительна.",
    eventInvitation: "Приглашение в событие",
    privateInvite: "Вас пригласили в закрытое событие",
    closeInvitation: "Закрыть приглашение",
    loading: "Загрузка...",
    eventUnavailable: "Событие недоступно.",
    acceptInvite: "Принять приглашение",
    join: "Войти",
    speakers: "спикеров",
    listeners: "слушателей",
  },
} satisfies Record<"en" | "ru", EventLabels>

async function fetcher(url: string) {
  const response = await fetch(url)
  const data = await response.json().catch(() => null)

  if (!response.ok) {
    throw new Error(data?.error || `Request failed with status ${response.status}`)
  }

  return data
}

export default function EventsTab({
  isRussian = false,
  inviteEventId = null,
  inviteToken = null,
  onInviteDismiss,
}: {
  isRussian?: boolean
  inviteEventId?: string | null
  inviteToken?: string | null
  onInviteDismiss?: () => void
}) {
  const labels = eventLabels[isRussian ? "ru" : "en"]
  const [filter, setFilter] = useState<EventsFilter>("all")
  const [showCreate, setShowCreate] = useState(false)
  const [creating, setCreating] = useState(false)
  const [activeEventId, setActiveEventId] = useState<string | null>(null)
  const [joiningEventId, setJoiningEventId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const eventsKey = `/api/events?type=${filter}`
  const {
    data,
    error: loadError,
    isLoading,
    mutate,
  } = useSWR<EventsResponse>(eventsKey, fetcher, {
    refreshInterval: 8000,
    revalidateOnFocus: true,
  })
  const {
    data: invite,
    error: inviteError,
    isLoading: inviteLoading,
  } = useSWR<InviteResponse>(
    inviteEventId && inviteToken ? `/api/events/${inviteEventId}/invite?token=${encodeURIComponent(inviteToken)}` : null,
    fetcher,
    {
      revalidateOnFocus: false,
      shouldRetryOnError: false,
    },
  )
  const events = data?.events ?? []
  const handleEventsChange = useCallback(() => {
    void mutate()
  }, [mutate])

  const joinEvent = async (eventId: string, options?: { inviteToken?: string | null }) => {
    setJoiningEventId(eventId)
    setError(null)

    try {
      const response = await fetch(
        `/api/events/${eventId}/join${options?.inviteToken ? `?inviteToken=${encodeURIComponent(options.inviteToken)}` : ""}`,
        { method: "POST" },
      )
      const payload = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(payload?.error || labels.couldNotJoinEvent)
      }

      setActiveEventId(eventId)
      if (options?.inviteToken) {
        onInviteDismiss?.()
      }
      await mutate()
    } catch (joinError) {
      setError(joinError instanceof Error ? joinError.message : labels.couldNotJoinEvent)
    } finally {
      setJoiningEventId(null)
    }
  }

  const createEvent = async (input: {
    title: string
    description: string
    event_type: EventType
    visibility: EventVisibility
  }) => {
    setCreating(true)
    setError(null)

    try {
      const response = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      })
      const payload = await response.json().catch(() => null)

      if (!response.ok) {
        throw new Error(payload?.error || labels.couldNotCreateEvent)
      }

      setShowCreate(false)
      await mutate()
      if (payload?.event?.id) {
        await joinEvent(String(payload.event.id))
      }
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : labels.couldNotCreateEvent)
    } finally {
      setCreating(false)
    }
  }

  return (
    <div style={{ display: "grid", gap: "16px" }}>
      <div
        style={{
          border: "1px solid var(--ui-border)",
          borderRadius: "22px",
          background: "linear-gradient(180deg, rgba(29, 155, 240, 0.10), rgba(255, 255, 255, 0.02))",
          padding: "16px",
          display: "grid",
          gap: "14px",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "14px", flexWrap: "wrap" }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ color: "var(--ui-primary)", fontFamily: "var(--font-mono)", fontSize: "12px", fontWeight: 850, marginBottom: "8px" }}>
              {labels.liveNow}
            </div>
            <div style={{ fontSize: "24px", lineHeight: 1.05, fontWeight: 900, color: "var(--ui-text)" }}>
              {labels.events}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            style={{
              minHeight: 40,
              padding: "0 15px",
              borderRadius: "999px",
              border: "none",
              background: "var(--ui-primary)",
              color: "#fff",
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              fontFamily: "var(--font-sans)",
              fontSize: "13px",
              fontWeight: 850,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            <Plus size={16} />
            <span>{labels.createEvent}</span>
          </button>
        </div>

        <div style={{ display: "flex", gap: "8px", overflowX: "auto", paddingBottom: "2px" }}>
          {(["all", "audio", "video"] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              style={{
                flex: "0 0 auto",
                minHeight: 34,
                padding: "0 13px",
                borderRadius: "999px",
                border: filter === value ? "1px solid var(--ui-primary)" : "1px solid var(--ui-border-stronger)",
                background: filter === value ? "rgba(29, 155, 240, 0.14)" : "transparent",
                color: filter === value ? "var(--ui-text)" : "var(--ui-muted-strong)",
                fontFamily: "var(--font-sans)",
                fontSize: "13px",
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              {value === "all" ? labels.all : value === "audio" ? labels.audio : labels.video}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div style={{ color: "var(--ui-danger)", fontSize: "13px" }}>
          {error}
        </div>
      ) : null}

      {loadError ? (
        <div style={{ padding: "40px 16px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "14px" }}>
          {labels.couldNotLoadEvents}
        </div>
      ) : isLoading ? (
        <div style={{ display: "grid", gap: "10px" }}>
          {[0, 1, 2].map((index) => (
            <div
              key={index}
              style={{
                height: 156,
                borderRadius: "18px",
                border: "1px solid var(--ui-border)",
                background: "var(--ui-surface-1)",
              }}
            />
          ))}
        </div>
      ) : events.length === 0 ? (
        <div
          style={{
            border: "1px solid var(--ui-border)",
            borderRadius: "20px",
            padding: "28px 18px",
            textAlign: "center",
            color: "var(--ui-muted-strong)",
            background: "var(--ui-panel)",
            fontSize: "14px",
            lineHeight: 1.5,
          }}
        >
          {labels.noEvents}
        </div>
      ) : (
        <div style={{ display: "grid", gap: "12px" }}>
          {events.map((event) => (
            <EventCard
              key={event.id}
              event={event}
              joining={joiningEventId === event.id}
              labels={labels}
              onJoin={(selectedEvent) => {
                void joinEvent(selectedEvent.id)
              }}
            />
          ))}
        </div>
      )}

      {showCreate ? (
        <CreateEventModal
          pending={creating}
          labels={labels}
          onClose={() => setShowCreate(false)}
          onCreate={createEvent}
        />
      ) : null}

      {inviteEventId && !activeEventId ? (
        <EventInviteSheet
          invite={invite}
          loading={inviteLoading}
          error={!inviteToken ? labels.invalidInvite : inviteError instanceof Error ? inviteError.message : null}
          joining={joiningEventId === invite?.event.id}
          labels={labels}
          onAccept={() => {
            if (invite?.event.id && inviteToken) {
              void joinEvent(invite.event.id, { inviteToken })
            }
          }}
          onClose={() => {
            onInviteDismiss?.()
          }}
        />
      ) : null}

      {activeEventId ? (
        <EventRoomModal
          isRussian={isRussian}
          eventId={activeEventId}
          onClose={() => setActiveEventId(null)}
          onEventsChange={handleEventsChange}
        />
      ) : null}
    </div>
  )
}

function EventInviteSheet({
  invite,
  loading,
  error,
  joining,
  labels,
  onAccept,
  onClose,
}: {
  invite?: InviteResponse
  loading: boolean
  error: string | null
  joining: boolean
  labels: EventLabels
  onAccept: () => void
  onClose: () => void
}) {
  if (typeof document === "undefined") {
    return null
  }

  return createPortal(
    <EventInviteSheetContent
      invite={invite}
      loading={loading}
      error={error}
      joining={joining}
      labels={labels}
      onAccept={onAccept}
      onClose={onClose}
    />,
    document.body,
  )
}

function EventInviteSheetContent({
  invite,
  loading,
  error,
  joining,
  labels,
  onAccept,
  onClose,
}: {
  invite?: InviteResponse
  loading: boolean
  error: string | null
  joining: boolean
  labels: EventLabels
  onAccept: () => void
  onClose: () => void
}) {
  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
        background: "rgba(0, 0, 0, 0.42)",
        padding: "0 12px max(24px, calc(24px + env(safe-area-inset-bottom)))",
      }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={labels.eventInvitation}
        onClick={(event) => event.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 520,
          border: "1px solid var(--ui-border)",
          borderRadius: "28px 28px 20px 20px",
          background: "var(--ui-bg-glass)",
          backdropFilter: "blur(24px)",
          boxShadow: "0 -24px 70px rgba(0, 0, 0, 0.44)",
          padding: "12px 18px 18px",
          animation: "eventInviteSheetIn 220ms ease-out",
        }}
      >
        <style>
          {"@keyframes eventInviteSheetIn { from { opacity: 0; transform: translateY(28px); } to { opacity: 1; transform: translateY(0); } }"}
        </style>
        <div style={{ display: "flex", justifyContent: "center", paddingBottom: 10 }}>
          <div style={{ width: 44, height: 4, borderRadius: 999, background: "var(--ui-border-stronger)" }} />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "var(--ui-muted-strong)", fontSize: 13, fontWeight: 800 }}>
            <LockKeyhole size={15} />
            <span>{labels.privateInvite}</span>
          </div>
          <button
            type="button"
            aria-label={labels.closeInvitation}
            onClick={onClose}
            style={{
              width: 32,
              height: 32,
              borderRadius: "50%",
              border: "1px solid var(--ui-border)",
              background: "var(--ui-surface)",
              color: "var(--ui-text)",
              display: "grid",
              placeItems: "center",
              cursor: "pointer",
            }}
          >
            <X size={16} />
          </button>
        </div>
        <div style={{ minHeight: 132, display: "grid", alignContent: "center", justifyItems: "center", textAlign: "center", gap: 10, padding: "18px 4px" }}>
          {loading ? (
            <div style={{ color: "var(--ui-muted)", fontSize: 14 }}>{labels.loading}</div>
          ) : error || !invite ? (
            <div style={{ color: "var(--ui-muted)", fontSize: 14 }}>{labels.eventUnavailable}</div>
          ) : (
            <>
              <div style={{ color: "var(--ui-text)", fontSize: 22, lineHeight: 1.1, fontWeight: 900, overflowWrap: "anywhere" }}>
                {invite.event.title}
              </div>
              {invite.event.description ? (
                <div style={{ maxWidth: 420, color: "var(--ui-muted-strong)", fontSize: 14, lineHeight: 1.45, overflowWrap: "anywhere" }}>
                  {invite.event.description}
                </div>
              ) : null}
            </>
          )}
        </div>
        <button
          type="button"
          onClick={onAccept}
          disabled={!invite || loading || Boolean(error) || joining}
          style={{
            width: "100%",
            minHeight: 52,
            border: "none",
            borderRadius: "999px",
            background: "var(--ui-primary)",
            color: "#fff",
            fontFamily: "var(--font-sans)",
            fontSize: 15,
            fontWeight: 900,
            cursor: !invite || loading || error || joining ? "default" : "pointer",
            opacity: !invite || loading || error || joining ? 0.62 : 1,
          }}
        >
          {joining ? "..." : labels.acceptInvite}
        </button>
      </div>
    </div>
  )
}
