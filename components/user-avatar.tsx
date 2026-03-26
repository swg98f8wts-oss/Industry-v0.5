"use client"

import type { CSSProperties } from "react"
import { sanitizeRenderableMediaUrl } from "@/lib/media-url"

export default function UserAvatar({
  src,
  initials,
  color,
  size,
  alt,
  style,
}: {
  src?: string | null
  initials: string
  color: string
  size: number
  alt?: string
  style?: CSSProperties
}) {
  const safeSrc = sanitizeRenderableMediaUrl(src)
  const sharedStyle: CSSProperties = {
    width: size,
    height: size,
    minWidth: size,
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    ...style,
  }

  if (safeSrc) {
    return (
      <img
        src={safeSrc}
        alt={alt ?? ""}
        style={{
          ...sharedStyle,
          objectFit: "cover",
          background: color,
        }}
      />
    )
  }

  return (
    <div
      style={{
        ...sharedStyle,
        fontSize: Math.max(10, Math.round(size * 0.3)),
        fontWeight: 800,
        color: "#000",
        background: color,
      }}
    >
      {initials}
    </div>
  )
}
