"use client"

import { useEffect, useRef } from "react"
import { ShieldCheckIcon } from "lucide-react"
import { ShareIcon, FlagIcon, TrashIcon, HideIcon } from "./icons"

export type PostActionLabels = {
  deletePostAction: string
  sharePost: string
  factCheckPost: string
  hidePostAction: string
  reportPost: string
}

export default function PostActionsMenu({
  canDelete,
  onDelete,
  onShare,
  onFactCheck,
  onHide,
  onReport,
  onClose,
  labels,
  position = "bottom-right",
}: {
  canDelete: boolean
  onDelete?: () => void
  onShare: () => void
  onFactCheck?: () => void
  onHide?: () => void
  onReport?: () => void
  onClose: () => void
  labels: PostActionLabels
  position?: "bottom-right" | "top-right"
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

  const placement = position === "top-right"
    ? { bottom: "calc(100% + 6px)", right: 0 }
    : { top: "calc(100% + 6px)", right: 0 }

  return (
    <div
      ref={ref}
      style={{
        position: "absolute",
        ...placement,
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
        <>
          <button
            style={{
              display: "flex", alignItems: "center", gap: "10px",
              width: "100%", padding: "13px 16px",
              border: "none", background: "transparent", cursor: "pointer",
              color: "var(--ui-danger)",
              fontFamily: "var(--font-sans)", fontSize: "14px", fontWeight: 600,
              textAlign: "left",
            }}
            onClick={(event) => { event.stopPropagation(); onDelete?.(); onClose() }}
          >
            <TrashIcon size={16} />
            <span>{labels.deletePostAction}</span>
          </button>
          <button
            style={{
              display: "flex", alignItems: "center", gap: "10px",
              width: "100%", padding: "13px 16px",
              border: "none", background: "transparent", cursor: "pointer",
              color: "var(--ui-text)",
              fontFamily: "var(--font-sans)", fontSize: "14px", fontWeight: 600,
              textAlign: "left",
            }}
            onClick={(event) => { event.stopPropagation(); onShare(); onClose() }}
          >
            <ShareIcon size={16} />
            <span>{labels.sharePost}</span>
          </button>
          {onFactCheck && (
            <button
              style={{
                display: "flex", alignItems: "center", gap: "10px",
                width: "100%", padding: "13px 16px",
                border: "none", background: "transparent", cursor: "pointer",
                color: "var(--ui-text)",
                fontFamily: "var(--font-sans)", fontSize: "14px", fontWeight: 600,
                textAlign: "left",
              }}
              onClick={(event) => { event.stopPropagation(); onFactCheck(); onClose() }}
            >
              <ShieldCheckIcon size={16} />
              <span>{labels.factCheckPost}</span>
            </button>
          )}
        </>
      ) : (
        <>
          <button
            style={{
              display: "flex", alignItems: "center", gap: "10px",
              width: "100%", padding: "13px 16px",
              border: "none", background: "transparent", cursor: "pointer",
              color: "var(--ui-text)",
              fontFamily: "var(--font-sans)", fontSize: "14px", fontWeight: 600,
              textAlign: "left",
            }}
            onClick={(event) => { event.stopPropagation(); onShare(); onClose() }}
          >
            <ShareIcon size={16} />
            <span>{labels.sharePost}</span>
          </button>
          {onFactCheck && (
            <button
              style={{
                display: "flex", alignItems: "center", gap: "10px",
                width: "100%", padding: "13px 16px",
                border: "none", background: "transparent", cursor: "pointer",
                color: "var(--ui-text)",
                fontFamily: "var(--font-sans)", fontSize: "14px", fontWeight: 600,
                textAlign: "left",
              }}
              onClick={(event) => { event.stopPropagation(); onFactCheck(); onClose() }}
            >
              <ShieldCheckIcon size={16} />
              <span>{labels.factCheckPost}</span>
            </button>
          )}
          {onHide && (
            <button
              style={{
                display: "flex", alignItems: "center", gap: "10px",
                width: "100%", padding: "13px 16px",
                border: "none", background: "transparent", cursor: "pointer",
                color: "var(--ui-text)",
                fontFamily: "var(--font-sans)", fontSize: "14px", fontWeight: 600,
                textAlign: "left",
              }}
              onClick={(event) => { event.stopPropagation(); onHide(); onClose() }}
            >
              <HideIcon size={16} />
              <span>{labels.hidePostAction}</span>
            </button>
          )}
          <button
            style={{
              display: "flex", alignItems: "center", gap: "10px",
              width: "100%", padding: "13px 16px",
              border: "none", background: "transparent", cursor: "pointer",
              color: "var(--ui-text)",
              fontFamily: "var(--font-sans)", fontSize: "14px", fontWeight: 600,
              textAlign: "left",
            }}
            onClick={(event) => { event.stopPropagation(); onReport?.(); onClose() }}
          >
            <FlagIcon size={16} />
            <span>{labels.reportPost}</span>
          </button>
        </>
      )}
    </div>
  )
}
