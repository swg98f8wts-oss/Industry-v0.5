"use client"

import { useEffect, useRef } from "react"
import { FlagIcon, TrashIcon } from "./icons"

export default function CommentActionsMenu({
  canDelete,
  onDelete,
  onReport,
  onClose,
  deleteLabel,
  reportLabel,
}: {
  canDelete: boolean
  onDelete?: () => void
  onReport?: () => void
  onClose: () => void
  deleteLabel: string
  reportLabel: string
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handler = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        onClose()
      }
    }

    setTimeout(() => document.addEventListener("mousedown", handler), 0)
    return () => document.removeEventListener("mousedown", handler)
  }, [onClose])

  return (
    <div
      ref={ref}
      style={{
        position: "absolute",
        top: "calc(100% + 6px)",
        right: 0,
        background: "var(--ui-panel-strong)",
        border: "1px solid var(--ui-border-stronger)",
        borderRadius: "16px",
        overflow: "hidden",
        minWidth: "182px",
        boxShadow: "0 8px 32px var(--ui-shadow)",
        zIndex: 300,
        animation: "menuIn 0.15s ease",
      }}
    >
      {canDelete ? (
        <button
          type="button"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            width: "100%",
            padding: "13px 16px",
            border: "none",
            background: "transparent",
            cursor: "pointer",
            color: "var(--ui-danger)",
            fontFamily: "var(--font-sans)",
            fontSize: "14px",
            fontWeight: 600,
            textAlign: "left",
          }}
          onClick={(event) => {
            event.stopPropagation()
            onDelete?.()
            onClose()
          }}
        >
          <TrashIcon size={16} />
          <span>{deleteLabel}</span>
        </button>
      ) : (
        <button
          type="button"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            width: "100%",
            padding: "13px 16px",
            border: "none",
            background: "transparent",
            cursor: "pointer",
            color: "var(--ui-text)",
            fontFamily: "var(--font-sans)",
            fontSize: "14px",
            fontWeight: 600,
            textAlign: "left",
          }}
          onClick={(event) => {
            event.stopPropagation()
            onReport?.()
            onClose()
          }}
        >
          <FlagIcon size={16} />
          <span>{reportLabel}</span>
        </button>
      )}
    </div>
  )
}
