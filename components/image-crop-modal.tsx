"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react"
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

function clampScale(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function getDistance(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function getCenter(a: { x: number; y: number }, b: { x: number; y: number }) {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  }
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
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const activePointersRef = useRef(new Map<number, { x: number; y: number }>())
  const gestureRef = useRef<
    | {
        type: "pan"
        pointerId: number
        startPoint: { x: number; y: number }
        startOffset: { x: number; y: number }
      }
    | {
        type: "pinch"
        pointerIds: [number, number]
        startDistance: number
        startScale: number
        anchor: { x: number; y: number }
      }
    | null
  >(null)
  const scaleRef = useRef(scale)
  const offsetRef = useRef(offset)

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
    activePointersRef.current.clear()
    gestureRef.current = null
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

  useEffect(() => {
    scaleRef.current = scale
  }, [scale])

  useEffect(() => {
    offsetRef.current = offset
  }, [offset])

  const displayWidth = imageSize ? imageSize.width * scale : config.viewportWidth
  const displayHeight = imageSize ? imageSize.height * scale : config.viewportHeight
  const left = (config.viewportWidth - displayWidth) / 2 + offset.x
  const top = (config.viewportHeight - displayHeight) / 2 + offset.y

  const maxScale = Math.max(minScale * 4, minScale + 0.75)

  const getLocalPoint = useCallback((clientX: number, clientY: number) => {
    const rect = viewportRef.current?.getBoundingClientRect()

    if (!rect) {
      return { x: clientX, y: clientY }
    }

    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    }
  }, [])

  const getPinchOffset = useCallback((params: {
    center: { x: number; y: number }
    anchor: { x: number; y: number }
    nextScale: number
  }) => {
    if (!imageSize) return offsetRef.current

    const leftAtScale = params.center.x - params.anchor.x * params.nextScale
    const topAtScale = params.center.y - params.anchor.y * params.nextScale

    return clampOffset(
      {
        x: leftAtScale - (config.viewportWidth - imageSize.width * params.nextScale) / 2,
        y: topAtScale - (config.viewportHeight - imageSize.height * params.nextScale) / 2,
      },
      imageSize,
      params.nextScale,
      {
        width: config.viewportWidth,
        height: config.viewportHeight,
      },
    )
  }, [config.viewportHeight, config.viewportWidth, imageSize])

  const restartGesture = useCallback(() => {
    if (!imageSize) {
      gestureRef.current = null
      return
    }

    const activePointers = Array.from(activePointersRef.current.entries())

    if (activePointers.length >= 2) {
      const [[firstId, firstPoint], [secondId, secondPoint]] = activePointers
      const center = getCenter(firstPoint, secondPoint)
      const currentScale = scaleRef.current
      const currentOffset = offsetRef.current
      const currentLeft = (config.viewportWidth - imageSize.width * currentScale) / 2 + currentOffset.x
      const currentTop = (config.viewportHeight - imageSize.height * currentScale) / 2 + currentOffset.y

      gestureRef.current = {
        type: "pinch",
        pointerIds: [firstId, secondId],
        startDistance: Math.max(getDistance(firstPoint, secondPoint), 1),
        startScale: currentScale,
        anchor: {
          x: (center.x - currentLeft) / currentScale,
          y: (center.y - currentTop) / currentScale,
        },
      }
      return
    }

    if (activePointers.length === 1) {
      const [[pointerId, point]] = activePointers
      gestureRef.current = {
        type: "pan",
        pointerId,
        startPoint: point,
        startOffset: offsetRef.current,
      }
      return
    }

    gestureRef.current = null
  }, [config.viewportHeight, config.viewportWidth, imageSize])

  const handlePointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (!imageSize || applying) return
    if (event.pointerType === "mouse" && event.button !== 0) return

    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    activePointersRef.current.set(event.pointerId, getLocalPoint(event.clientX, event.clientY))
    restartGesture()
  }, [applying, getLocalPoint, imageSize, restartGesture])

  const handlePointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (!imageSize || applying || !activePointersRef.current.has(event.pointerId)) return

    event.preventDefault()
    activePointersRef.current.set(event.pointerId, getLocalPoint(event.clientX, event.clientY))
    const gesture = gestureRef.current

    if (!gesture) return

    if (gesture.type === "pinch") {
      const first = activePointersRef.current.get(gesture.pointerIds[0])
      const second = activePointersRef.current.get(gesture.pointerIds[1])

      if (!first || !second) return

      const distance = Math.max(getDistance(first, second), 1)
      const center = getCenter(first, second)
      const nextScale = clampScale(
        gesture.startScale * (distance / gesture.startDistance),
        minScale,
        maxScale,
      )
      const nextOffset = getPinchOffset({
        center,
        anchor: gesture.anchor,
        nextScale,
      })

      setScale(nextScale)
      scaleRef.current = nextScale
      setOffset(nextOffset)
      offsetRef.current = nextOffset
      return
    }

    const pointer = activePointersRef.current.get(gesture.pointerId)
    if (!pointer) return

    const nextOffset = clampOffset(
      {
        x: gesture.startOffset.x + (pointer.x - gesture.startPoint.x),
        y: gesture.startOffset.y + (pointer.y - gesture.startPoint.y),
      },
      imageSize,
      scaleRef.current,
      {
        width: config.viewportWidth,
        height: config.viewportHeight,
      },
    )

    setOffset(nextOffset)
    offsetRef.current = nextOffset
  }, [applying, config.viewportHeight, config.viewportWidth, getLocalPoint, getPinchOffset, imageSize, maxScale, minScale])

  const handlePointerEnd = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(event.pointerId)

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }

    restartGesture()
  }, [restartGesture])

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
            ref={viewportRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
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
