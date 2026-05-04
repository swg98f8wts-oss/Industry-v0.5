"use client"

import { useEffect, useState } from "react"
import { X } from "lucide-react"

import type { EventType, EventVisibility } from "@/lib/events/types"

type CreateEventInput = {
  title: string
  description: string
  event_type: EventType
  visibility: EventVisibility
}

export default function CreateEventModal({
  pending,
  labels,
  onClose,
  onCreate,
}: {
  pending?: boolean
  labels: {
    createEvent: string
    createEventModal: string
    audio: string
    video: string
    closeInvitation: string
    titleRequired: string
    titlePlaceholder: string
    descriptionPlaceholder: string
    eventType: string
    visibility: string
    visibilityPublic: string
    visibilityFollowers: string
    visibilityPrivate: string
  }
  onClose: () => void
  onCreate: (input: CreateEventInput) => Promise<void>
}) {
  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [eventType, setEventType] = useState<EventType>("audio")
  const [visibility, setVisibility] = useState<EventVisibility>("public")
  const [error, setError] = useState<string | null>(null)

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

  const handleSubmit = async () => {
    const nextTitle = title.trim()
    if (!nextTitle) {
      setError(labels.titleRequired)
      return
    }

    setError(null)
    await onCreate({
      title: nextTitle,
      description: description.trim(),
      event_type: eventType,
      visibility,
    })
  }

  return (
    <div
      data-disable-pull-to-refresh="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 520,
        background: "var(--ui-overlay)",
        backdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
        fontFamily: "var(--font-sans)",
        overflowY: "auto",
        WebkitOverflowScrolling: "touch",
        paddingTop: "env(safe-area-inset-top)",
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "600px",
          height: "min(92dvh, 720px)",
          minHeight: 0,
          overflow: "hidden",
          background: "var(--ui-panel)",
          border: "1px solid var(--ui-border-strong)",
          borderBottom: "none",
          borderRadius: "24px 24px 0 0",
          padding: "18px",
          paddingBottom: "max(18px, env(safe-area-inset-bottom))",
          boxShadow: "0 24px 80px -44px var(--ui-shadow)",
          display: "flex",
          flexDirection: "column",
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "16px", flexShrink: 0 }}>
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
            aria-label={labels.closeInvitation}
          >
            <X size={17} />
          </button>
          <div style={{ flex: 1, textAlign: "center", fontSize: "16px", fontWeight: 850 }}>
            {labels.createEventModal}
          </div>
          <div style={{ width: 34 }} />
        </div>

        <div
          style={{
            display: "grid",
            gap: "12px",
            minHeight: 0,
            overflowY: "auto",
            overscrollBehavior: "contain",
            WebkitOverflowScrolling: "touch",
            paddingBottom: "max(8px, env(safe-area-inset-bottom))",
          }}
        >
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value.slice(0, 120))}
            placeholder={labels.titlePlaceholder}
            style={{
              width: "100%",
              boxSizing: "border-box",
              border: "1px solid var(--ui-border-stronger)",
              background: "var(--ui-surface-2)",
              color: "var(--ui-text)",
              borderRadius: "14px",
              padding: "13px 14px",
              fontFamily: "var(--font-sans)",
              fontSize: "16px",
              outline: "none",
            }}
          />
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value.slice(0, 800))}
            placeholder={labels.descriptionPlaceholder}
            rows={4}
            style={{
              width: "100%",
              boxSizing: "border-box",
              border: "1px solid var(--ui-border-stronger)",
              background: "var(--ui-surface-2)",
              color: "var(--ui-text)",
              borderRadius: "14px",
              padding: "13px 14px",
              fontFamily: "var(--font-sans)",
              fontSize: "15px",
              lineHeight: 1.5,
              resize: "vertical",
              outline: "none",
            }}
          />

          <div style={{ display: "grid", gap: "8px" }}>
            <div style={{ color: "var(--ui-muted)", fontFamily: "var(--font-mono)", fontSize: "12px" }}>
              {labels.eventType}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "8px" }}>
              {(["audio", "video"] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setEventType(type)}
                  style={{
                    minHeight: 42,
                    borderRadius: "14px",
                    border: eventType === type ? "1px solid var(--ui-primary)" : "1px solid var(--ui-border-stronger)",
                    background: eventType === type ? "rgba(29, 155, 240, 0.14)" : "transparent",
                    color: eventType === type ? "var(--ui-text)" : "var(--ui-muted-strong)",
                    fontFamily: "var(--font-sans)",
                    fontSize: "13px",
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  {type === "audio" ? labels.audio : labels.video}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: "grid", gap: "8px" }}>
            <div style={{ color: "var(--ui-muted)", fontFamily: "var(--font-mono)", fontSize: "12px" }}>
              {labels.visibility}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "8px" }}>
              {(["public", "followers", "private"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setVisibility(value)}
                  style={{
                    minHeight: 40,
                    borderRadius: "14px",
                    border: visibility === value ? "1px solid var(--ui-primary)" : "1px solid var(--ui-border-stronger)",
                    background: visibility === value ? "rgba(29, 155, 240, 0.14)" : "transparent",
                    color: visibility === value ? "var(--ui-text)" : "var(--ui-muted-strong)",
                    fontFamily: "var(--font-sans)",
                    fontSize: "12px",
                    fontWeight: 800,
                    cursor: "pointer",
                    textTransform: "capitalize",
                  }}
                >
                  {value === "public"
                    ? labels.visibilityPublic
                    : value === "followers"
                      ? labels.visibilityFollowers
                      : labels.visibilityPrivate}
                </button>
              ))}
            </div>
          </div>

          {error ? (
            <div style={{ color: "var(--ui-danger)", fontSize: "13px" }}>
              {error}
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => { void handleSubmit() }}
            disabled={pending}
            style={{
              minHeight: 46,
              borderRadius: "999px",
              border: "none",
              background: "var(--ui-primary)",
              color: "#fff",
              fontFamily: "var(--font-sans)",
              fontSize: "14px",
              fontWeight: 850,
              cursor: pending ? "default" : "pointer",
              opacity: pending ? 0.65 : 1,
            }}
          >
            {pending ? "..." : labels.createEventModal}
          </button>
        </div>
      </div>
    </div>
  )
}
