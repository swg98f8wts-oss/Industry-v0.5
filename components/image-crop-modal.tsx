"use client"

import { useCallback, useEffect, useState } from "react"
import Cropper, { type Area } from "react-easy-crop"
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
  zoomOut: string
  zoomIn: string
}

const CROP_CONFIG = {
  avatar: {
    viewportWidth: 260,
    viewportHeight: 260,
    outputWidth: 800,
    outputHeight: 800,
    borderRadius: "50%",
    aspect: 1,
    cropShape: "round" as const,
  },
  banner: {
    viewportWidth: 320,
    viewportHeight: 128,
    outputWidth: 1500,
    outputHeight: 500,
    borderRadius: "20px",
    aspect: 3,
    cropShape: "rect" as const,
  },
} as const

function clampArea(area: Area, width: number, height: number) {
  const x = Math.max(0, Math.min(width, Math.round(area.x)))
  const y = Math.max(0, Math.min(height, Math.round(area.y)))
  const croppedWidth = Math.max(1, Math.min(width - x, Math.round(area.width)))
  const croppedHeight = Math.max(1, Math.min(height - y, Math.round(area.height)))

  return {
    x,
    y,
    width: croppedWidth,
    height: croppedHeight,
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
  const minZoom = 1
  const maxZoom = 4
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(minZoom)
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null)
  const [mediaReady, setMediaReady] = useState(false)
  const [applying, setApplying] = useState(false)

  useEffect(() => {
    setCrop({ x: 0, y: 0 })
    setZoom(minZoom)
    setCroppedAreaPixels(null)
    setMediaReady(false)
  }, [minZoom, mode, src])

  const adjustZoom = useCallback((delta: number) => {
    setZoom((current) => {
      const nextZoom = current + delta
      return Math.min(maxZoom, Math.max(minZoom, Number(nextZoom.toFixed(2))))
    })
  }, [maxZoom, minZoom])

  const handleCropAreaChange = useCallback((_croppedArea: Area, nextPixels: Area) => {
    setCroppedAreaPixels(nextPixels)
  }, [])

  const handleApply = useCallback(async () => {
    if (!mediaReady || applying) return

    setApplying(true)
    try {
      const image = await loadImage(src)
      const cropArea = clampArea(
        croppedAreaPixels ?? {
          x: 0,
          y: 0,
          width: image.naturalWidth,
          height: image.naturalHeight,
        },
        image.naturalWidth,
        image.naturalHeight,
      )

      const canvas = document.createElement("canvas")
      canvas.width = config.outputWidth
      canvas.height = config.outputHeight

      const context = canvas.getContext("2d")
      if (!context) {
        throw new Error("Canvas is not supported")
      }

      context.drawImage(
        image,
        cropArea.x,
        cropArea.y,
        cropArea.width,
        cropArea.height,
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
  }, [applying, config.outputHeight, config.outputWidth, croppedAreaPixels, mediaReady, mode, onApply, src])

  const title = mode === "avatar" ? labels.adjustPhoto : labels.adjustBanner
  const applyLabel = mode === "avatar" ? labels.usePhoto : labels.useBanner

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
            style={{
              width: config.viewportWidth,
              height: config.viewportHeight,
              borderRadius: config.borderRadius,
              overflow: "hidden",
              position: "relative",
              background: "var(--ui-surface-2)",
              boxShadow: "0 18px 48px rgba(15, 23, 42, 0.22)",
            }}
          >
            <Cropper
              image={src}
              crop={crop}
              zoom={zoom}
              aspect={config.aspect}
              cropShape={config.cropShape}
              showGrid={false}
              minZoom={minZoom}
              maxZoom={maxZoom}
              zoomWithScroll
              objectFit="cover"
              roundCropAreaPixels
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropAreaChange={handleCropAreaChange}
              onMediaLoaded={() => {
                setMediaReady(true)
              }}
              style={{
                containerStyle: {
                  background: "var(--ui-surface-2)",
                },
                mediaStyle: {
                  userSelect: "none",
                },
                cropAreaStyle: {
                  border: "none",
                  boxShadow: "0 0 0 9999px rgba(8, 10, 18, 0.48)",
                },
              }}
            />

            {!mediaReady && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--ui-muted)",
                  fontSize: "14px",
                  pointerEvents: "none",
                }}
              >
                {labels.loading}
              </div>
            )}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            marginTop: "12px",
          }}
        >
          <div style={{ display: "flex", gap: "8px", flexShrink: 0 }}>
            <button
              type="button"
              onClick={() => adjustZoom(-0.25)}
              disabled={!mediaReady || applying || zoom <= minZoom}
              aria-label={labels.zoomOut}
              title={labels.zoomOut}
              style={{
                width: 36,
                height: 36,
                borderRadius: "12px",
                border: "1px solid var(--ui-border-strongest)",
                background: "transparent",
                color: "var(--ui-text)",
                fontSize: "18px",
                fontWeight: 700,
                cursor: "pointer",
                opacity: !mediaReady || applying || zoom <= minZoom ? 0.5 : 1,
              }}
            >
              -
            </button>
            <button
              type="button"
              onClick={() => adjustZoom(0.25)}
              disabled={!mediaReady || applying || zoom >= maxZoom}
              aria-label={labels.zoomIn}
              title={labels.zoomIn}
              style={{
                width: 36,
                height: 36,
                borderRadius: "12px",
                border: "1px solid var(--ui-border-strongest)",
                background: "transparent",
                color: "var(--ui-text)",
                fontSize: "18px",
                fontWeight: 700,
                cursor: "pointer",
                opacity: !mediaReady || applying || zoom >= maxZoom ? 0.5 : 1,
              }}
            >
              +
            </button>
          </div>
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
            onClick={handleApply}
            disabled={applying || !mediaReady}
            style={{
              flex: 1,
              padding: "11px 14px",
              borderRadius: "14px",
              border: "none",
              background: "var(--ui-primary)",
              color: "var(--ui-primary-contrast, #fff)",
              fontFamily: "var(--font-sans)",
              fontSize: "14px",
              fontWeight: 800,
              cursor: "pointer",
              opacity: applying || !mediaReady ? 0.6 : 1,
            }}
          >
            {applying ? labels.loading : applyLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
