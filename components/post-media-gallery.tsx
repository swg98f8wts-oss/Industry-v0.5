"use client"

import { useCallback, useMemo, useState } from "react"

import { BackIcon, XIcon } from "@/components/icons"
import { sanitizeRenderableMediaUrl } from "@/lib/media-url"
import { resolvePostMedia } from "@/lib/post-media"
import type { Post, PostMedia } from "@/lib/types"

function getSafeMedia(post: Pick<Post, "image_url" | "media">) {
  return resolvePostMedia(post)
    .map((item) => ({
      ...item,
      safeUrl: sanitizeRenderableMediaUrl(item.url),
    }))
    .filter((item): item is PostMedia & { safeUrl: string } => Boolean(item.safeUrl))
}

function getGridTemplate(mediaCount: number) {
  if (mediaCount <= 1) {
    return {
      gridTemplateColumns: "1fr",
      gridTemplateRows: "minmax(220px, 1fr)",
    }
  }

  if (mediaCount === 3) {
    return {
      gridTemplateColumns: "1.25fr 1fr",
      gridTemplateRows: "minmax(160px, 220px) minmax(160px, 220px)",
    }
  }

  return {
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    gridTemplateRows: mediaCount === 2 ? "minmax(180px, 260px)" : "repeat(2, minmax(140px, 200px))",
  }
}

export default function PostMediaGallery({
  post,
  maxHeight = 320,
  borderRadius = 14,
}: {
  post: Pick<Post, "image_url" | "media">
  maxHeight?: number
  borderRadius?: number
}) {
  const media = useMemo(() => getSafeMedia(post), [post])
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const [touchStartX, setTouchStartX] = useState<number | null>(null)

  const closeViewer = useCallback(() => {
    setActiveIndex(null)
    setTouchStartX(null)
  }, [])

  const showPrevious = useCallback(() => {
    setActiveIndex((current) => {
      if (current === null) return current
      return current === 0 ? media.length - 1 : current - 1
    })
  }, [media.length])

  const showNext = useCallback(() => {
    setActiveIndex((current) => {
      if (current === null) return current
      return current === media.length - 1 ? 0 : current + 1
    })
  }, [media.length])

  if (media.length === 0) {
    return null
  }

  const gridTemplate = getGridTemplate(media.length)
  const activeMedia = activeIndex !== null ? media[activeIndex] : null

  return (
    <>
      <div
        style={{
          display: "grid",
          gap: "6px",
          width: "100%",
          marginBottom: "10px",
          ...gridTemplate,
        }}
        onClick={(event) => event.stopPropagation()}
      >
        {media.map((item, index) => {
          const spansBothRows = media.length === 3 && index === 0
          return (
            <button
              key={`${item.safeUrl}-${index}`}
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                setActiveIndex(index)
              }}
              style={{
                position: "relative",
                overflow: "hidden",
                border: "none",
                padding: 0,
                margin: 0,
                borderRadius: `${borderRadius}px`,
                cursor: "pointer",
                background: "var(--ui-surface-1)",
                minHeight: media.length === 1 ? Math.min(maxHeight, 320) : 150,
                gridRow: spansBothRows ? "span 2" : undefined,
              }}
            >
              {item.type === "video" ? (
                <video
                  src={item.safeUrl}
                  playsInline
                  muted
                  preload="metadata"
                  style={{
                    width: "100%",
                    height: "100%",
                    maxHeight,
                    objectFit: "cover",
                    display: "block",
                    background: "var(--ui-surface)",
                  }}
                />
              ) : (
                <img
                  src={item.safeUrl}
                  alt="Post media"
                  style={{
                    width: "100%",
                    height: "100%",
                    maxHeight,
                    objectFit: "cover",
                    display: "block",
                  }}
                />
              )}
              {item.type === "video" && (
                <span
                  style={{
                    position: "absolute",
                    right: 10,
                    bottom: 10,
                    padding: "6px 10px",
                    borderRadius: "999px",
                    background: "rgba(0,0,0,0.55)",
                    color: "#fff",
                    fontSize: "12px",
                    fontWeight: 700,
                    letterSpacing: "-0.02em",
                  }}
                >
                  Video
                </span>
              )}
            </button>
          )
        })}
      </div>

      {activeMedia && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 700,
            background: "rgba(0, 0, 0, 0.92)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
          onClick={closeViewer}
          onTouchStart={(event) => {
            setTouchStartX(event.touches[0]?.clientX ?? null)
          }}
          onTouchEnd={(event) => {
            if (touchStartX === null) return
            const endX = event.changedTouches[0]?.clientX ?? touchStartX
            const delta = endX - touchStartX
            if (Math.abs(delta) >= 48 && media.length > 1) {
              if (delta > 0) {
                showPrevious()
              } else {
                showNext()
              }
            }
            setTouchStartX(null)
          }}
        >
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              closeViewer()
            }}
            style={{
              position: "absolute",
              top: 18,
              right: 18,
              width: 40,
              height: 40,
              borderRadius: "999px",
              border: "1px solid rgba(255,255,255,0.18)",
              background: "rgba(16, 16, 16, 0.5)",
              color: "#fff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <XIcon size={18} />
          </button>

          {media.length > 1 && (
            <>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation()
                  showPrevious()
                }}
                style={{
                  position: "absolute",
                  left: 18,
                  top: "50%",
                  transform: "translateY(-50%)",
                  width: 42,
                  height: 42,
                  borderRadius: "999px",
                  border: "1px solid rgba(255,255,255,0.18)",
                  background: "rgba(16, 16, 16, 0.5)",
                  color: "#fff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
              >
                <BackIcon size={20} />
              </button>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation()
                  showNext()
                }}
                style={{
                  position: "absolute",
                  right: 18,
                  top: "50%",
                  transform: "translateY(-50%) rotate(180deg)",
                  width: 42,
                  height: 42,
                  borderRadius: "999px",
                  border: "1px solid rgba(255,255,255,0.18)",
                  background: "rgba(16, 16, 16, 0.5)",
                  color: "#fff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
              >
                <BackIcon size={20} />
              </button>
            </>
          )}

          <div
            onClick={(event) => event.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: "min(96vw, 1080px)",
              maxHeight: "calc(100dvh - 48px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {activeMedia.type === "video" ? (
              <video
                src={activeMedia.safeUrl}
                controls
                playsInline
                autoPlay
                style={{
                  width: "100%",
                  maxHeight: "calc(100dvh - 72px)",
                  objectFit: "contain",
                  borderRadius: "18px",
                  background: "#000",
                }}
              />
            ) : (
              <img
                src={activeMedia.safeUrl}
                alt="Post media"
                style={{
                  width: "100%",
                  maxHeight: "calc(100dvh - 72px)",
                  objectFit: "contain",
                  borderRadius: "18px",
                }}
              />
            )}
          </div>

          {media.length > 1 && (
            <div
              style={{
                position: "absolute",
                bottom: 18,
                left: "50%",
                transform: "translateX(-50%)",
                display: "flex",
                alignItems: "center",
                gap: "8px",
                padding: "8px 12px",
                borderRadius: "999px",
                background: "rgba(16, 16, 16, 0.5)",
                border: "1px solid rgba(255,255,255,0.1)",
              }}
            >
              {media.map((item, index) => (
                <button
                  key={`${item.safeUrl}-dot-${index}`}
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation()
                    setActiveIndex(index)
                  }}
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: "999px",
                    border: "none",
                    background: index === activeIndex ? "#fff" : "rgba(255,255,255,0.35)",
                    cursor: "pointer",
                    padding: 0,
                  }}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </>
  )
}
