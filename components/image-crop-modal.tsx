"use client"

import { useCallback, useEffect, useMemo, useState, type PointerEvent as ReactPointerEvent } from "react"
import { XIcon } from "./icons"

type CropMode = "avatar" | "banner"

type CropLabels = {
  adjustPhoto: string
  adjustBanner: string
  zoom: string
  loading: string
  cancel: string
  usePhoto: string
  useBanner: string
}

const CROP_CONFIG = {
  avatar: {
    viewportWidth: 260,
    viewportHeight: 260,
    outputWidth: 800,
    outputHeight: 800,
    borderRadius: "50%",
  },
  banner: {
    viewportWidth: 320,
    viewportHeight: 128,
    outputWidth: 1500,
    outputHeight: 500,
    borderRadius: "20px",
  },
} as const

function clampOffset(
  offset: { x: number; y: number },
  imageSize: { width: number; height: number },
  scale: number,
  viewport: { width: number; height: number },
) {
  const halfX = Math.max(0, (imageSize.width * scale - viewport.width) / 2)
  const halfY = Math.max(0, (imageSize.height * scale - viewport.height) / 2)

  return {
    x: Math.min(halfX, Math.max(-halfX, offset.x)),
    y: Math.min(halfY, Math.max(-halfY, offset.y)),
  }
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error("Failed to load image"))
    image.src = src
  })
}

export default function ImageCropModal({
  mode,
  src,
  labels,
  onClose,
  onApply,
}: {
  mode: CropMode
  src: string
  labels: CropLabels
  onClose: () => void
  onApply: (file: File) => Promise<void> | void
}) {
  const config = CROP_CONFIG[mode]
  const [imageSize, setImageSize] = useState<{ width: number; height: number } | null>(null)
  const [scale, setScale] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [applying, setApplying] = useState(false)

  useEffect(() => {
    let active = true

    void loadImage(src)
      .then((image) => {
        if (!active) return
        setImageSize({ width: image.naturalWidth, height: image.naturalHeight })
      })
      .catch(() => {
        if (!active) return
        setImageSize(null)
      })

    return () => {
      active = false
    }
  }, [src])

  const minScale = useMemo(() => {
    if (!imageSize) return 1
    return Math.max(
      config.viewportWidth / imageSize.width,
      config.viewportHeight / imageSize.height,
    )
  }, [config.viewportHeight, config.viewportWidth, imageSize])

  useEffect(() => {
    if (!imageSize) return
    setScale(minScale)
    setOffset({ x: 0, y: 0 })
  }, [imageSize, minScale])

  useEffect(() => {
    if (!imageSize) return
    setOffset((current) =>
      clampOffset(current, imageSize, scale, {
        width: config.viewportWidth,
        height: config.viewportHeight,
      }),
    )
  }, [config.viewportHeight, config.viewportWidth, imageSize, scale])

  const displayWidth = imageSize ? imageSize.width * scale : config.viewportWidth
  const displayHeight = imageSize ? imageSize.height * scale : config.viewportHeight
  const left = (config.viewportWidth - displayWidth) / 2 + offset.x
  const top = (config.viewportHeight - displayHeight) / 2 + offset.y

  const handlePointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (!imageSize) return
    event.preventDefault()

    const startPoint = { x: event.clientX, y: event.clientY }
    const startOffset = offset

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const nextOffset = {
        x: startOffset.x + (moveEvent.clientX - startPoint.x),
        y: startOffset.y + (moveEvent.clientY - startPoint.y),
      }

      setOffset(
        clampOffset(nextOffset, imageSize, scale, {
          width: config.viewportWidth,
          height: config.viewportHeight,
        }),
      )
    }

    const handlePointerUp = () => {
      window.removeEventListener("pointermove", handlePointerMove)
      window.removeEventListener("pointerup", handlePointerUp)
    }

    window.addEventListener("pointermove", handlePointerMove)
    window.addEventListener("pointerup", handlePointerUp)
  }, [config.viewportHeight, config.viewportWidth, imageSize, offset, scale])

  const handleApply = useCallback(async () => {
    if (!imageSize || applying) return

    setApplying(true)
    try {
      const image = await loadImage(src)
      const canvas = document.createElement("canvas")
      canvas.width = config.outputWidth
      canvas.height = config.outputHeight

      const context = canvas.getContext("2d")
      if (!context) {
        throw new Error("Canvas is not supported")
      }

      const sourceX = Math.max(0, (0 - left) / scale)
      const sourceY = Math.max(0, (0 - top) / scale)
      const sourceWidth = Math.min(image.naturalWidth - sourceX, config.viewportWidth / scale)
      const sourceHeight = Math.min(image.naturalHeight - sourceY, config.viewportHeight / scale)

      context.drawImage(
        image,
        sourceX,
        sourceY,
        sourceWidth,
        sourceHeight,
        0,
        0,
        canvas.width,
        canvas.height,
      )

      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, "image/png", 0.92)
      })

      if (!blob) {
        throw new Error("Failed to crop image")
      }

      const file = new File(
        [blob],
        mode === "avatar" ? "profile-photo.png" : "profile-banner.png",
        { type: "image/png" },
      )

      await onApply(file)
    } finally {
      setApplying(false)
    }
  }, [applying, config.outputHeight, config.outputWidth, config.viewportHeight, config.viewportWidth, imageSize, left, mode, onApply, scale, src, top])

  const title = mode === "avatar" ? labels.adjustPhoto : labels.adjustBanner
  const applyLabel = mode === "avatar" ? labels.usePhoto : labels.useBanner
  const maxScale = Math.max(minScale * 3, minScale + 0.5)

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 700,
        background: "var(--ui-overlay)",
        backdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "flex-end",
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "600px",
          margin: "0 auto",
          background: "var(--ui-panel)",
          borderRadius: "24px 24px 0 0",
          border: "1px solid var(--ui-border-strong)",
          borderBottom: "none",
          padding: "20px 18px",
          paddingBottom: "max(20px, env(safe-area-inset-bottom))",
          animation: "slideUp 0.25s cubic-bezier(0.34,1.2,0.64,1)",
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "20px" }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              width: 32,
              height: 32,
              borderRadius: "50%",
              border: "none",
              background: "var(--ui-surface)",
              color: "var(--ui-text)",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <XIcon size={16} />
          </button>
          <span style={{ flex: 1, textAlign: "center", fontSize: "16px", fontWeight: 800 }}>
            {title}
          </span>
          <div style={{ width: 32 }} />
        </div>

        <div
          style={{
            padding: "20px 12px",
            borderRadius: "22px",
            border: "1px solid var(--ui-border)",
            background: "var(--ui-surface-1)",
            display: "flex",
            justifyContent: "center",
          }}
        >
          <div
            onPointerDown={handlePointerDown}
            style={{
              width: config.viewportWidth,
              height: config.viewportHeight,
              borderRadius: config.borderRadius,
              overflow: "hidden",
              position: "relative",
              cursor: imageSize ? "grab" : "default",
              touchAction: "none",
              background: "var(--ui-surface-2)",
              boxShadow: "0 18px 48px rgba(15, 23, 42, 0.22)",
            }}
          >
            {imageSize ? (
              <img
                src={src}
                alt=""
                draggable={false}
                style={{
                  position: "absolute",
                  left,
                  top,
                  width: displayWidth,
                  height: displayHeight,
                  userSelect: "none",
                  pointerEvents: "none",
                }}
              />
            ) : (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "var(--ui-muted)",
                    fontSize: "14px",
                  }}
                >
                {labels.loading}
              </div>
            )}
          </div>
        </div>

        <div style={{ marginTop: "18px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
            <span style={{ fontSize: "13px", fontWeight: 700 }}>{labels.zoom}</span>
            <span style={{ fontSize: "12px", fontFamily: "var(--font-mono)", color: "var(--ui-muted)" }}>
              {Math.round((scale / minScale) * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={minScale}
            max={maxScale}
            step={0.01}
            value={scale}
            onChange={(event) => setScale(Number(event.target.value))}
            disabled={!imageSize || applying}
            style={{ width: "100%" }}
          />
        </div>

        <div style={{ display: "flex", gap: "10px", marginTop: "18px" }}>
          <button
            type="button"
            onClick={onClose}
            disabled={applying}
            style={{
              flex: 1,
              padding: "11px 14px",
              borderRadius: "14px",
              border: "1px solid var(--ui-border-strongest)",
              background: "transparent",
              color: "var(--ui-text)",
              fontFamily: "var(--font-sans)",
              fontSize: "14px",
              fontWeight: 700,
              cursor: "pointer",
              opacity: applying ? 0.6 : 1,
            }}
          >
            {labels.cancel}
          </button>
          <button
            type="button"
            onClick={() => void handleApply()}
            disabled={!imageSize || applying}
            style={{
              flex: 1,
              padding: "11px 14px",
              borderRadius: "14px",
              border: "none",
              background: "var(--ui-primary)",
              color: "#fff",
              fontFamily: "var(--font-sans)",
              fontSize: "14px",
              fontWeight: 700,
              cursor: "pointer",
              opacity: !imageSize || applying ? 0.6 : 1,
            }}
          >
            {applying ? "..." : applyLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
