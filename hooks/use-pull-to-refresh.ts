"use client"

import { useCallback, useRef, useState } from "react"
import type { RefObject, TouchEvent } from "react"

const DEFAULT_PULL_THRESHOLD = 72
const DEFAULT_MAX_PULL_DISTANCE = 108
const DRAG_RESISTANCE = 0.5

function isIgnoredPullTarget(target: EventTarget | null) {
  if (!(target instanceof Element)) {
    return false
  }

  return Boolean(
    target.closest(
      'input, textarea, select, button, a, [contenteditable="true"], [data-disable-pull-to-refresh="true"]',
    ),
  )
}

export function usePullToRefresh({
  containerRef,
  enabled,
  onRefresh,
  threshold = DEFAULT_PULL_THRESHOLD,
  maxDistance = DEFAULT_MAX_PULL_DISTANCE,
}: {
  containerRef: RefObject<HTMLDivElement | null>
  enabled: boolean
  onRefresh: () => Promise<void>
  threshold?: number
  maxDistance?: number
}) {
  const [pullDistance, setPullDistance] = useState(0)
  const [isPullReady, setIsPullReady] = useState(false)
  const [isPulling, setIsPulling] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const startYRef = useRef<number | null>(null)
  const trackingRef = useRef(false)

  const resetPull = useCallback(() => {
    trackingRef.current = false
    startYRef.current = null
    setIsPulling(false)
    setIsPullReady(false)
    setPullDistance(0)
  }, [])

  const handleTouchStart = useCallback((event: TouchEvent<HTMLDivElement>) => {
    if (!enabled || isRefreshing || event.touches.length !== 1) {
      return
    }

    if (isIgnoredPullTarget(event.target)) {
      return
    }

    const container = containerRef.current
    if (!container || container.scrollTop > 0) {
      return
    }

    startYRef.current = event.touches[0]?.clientY ?? null
    trackingRef.current = startYRef.current !== null
    setIsPulling(false)
    setIsPullReady(false)
  }, [containerRef, enabled, isRefreshing])

  const handleTouchMove = useCallback((event: TouchEvent<HTMLDivElement>) => {
    if (!trackingRef.current || startYRef.current === null || isRefreshing) {
      return
    }

    const container = containerRef.current
    if (!container || container.scrollTop > 0) {
      resetPull()
      return
    }

    const currentY = event.touches[0]?.clientY ?? startYRef.current
    const delta = currentY - startYRef.current

    if (delta <= 0) {
      setIsPulling(false)
      setIsPullReady(false)
      setPullDistance(0)
      return
    }

    const nextDistance = Math.min(maxDistance, delta * DRAG_RESISTANCE)
    setIsPulling(true)
    setPullDistance(nextDistance)
    setIsPullReady(nextDistance >= threshold)
    event.preventDefault()
  }, [containerRef, isRefreshing, maxDistance, resetPull, threshold])

  const finishRefresh = useCallback(async () => {
    setIsRefreshing(true)
    setIsPulling(false)
    setIsPullReady(false)
    setPullDistance(Math.min(maxDistance, threshold * 0.78))

    try {
      await onRefresh()
    } finally {
      if (typeof window !== "undefined") {
        await new Promise((resolve) => window.setTimeout(resolve, 240))
      }
      setIsRefreshing(false)
      setPullDistance(0)
      trackingRef.current = false
      startYRef.current = null
    }
  }, [maxDistance, onRefresh, threshold])

  const handleTouchEnd = useCallback(() => {
    if (!trackingRef.current || isRefreshing) {
      return
    }

    if (pullDistance >= threshold) {
      trackingRef.current = false
      startYRef.current = null
      void finishRefresh()
      return
    }

    resetPull()
  }, [finishRefresh, isRefreshing, pullDistance, resetPull, threshold])

  const handleTouchCancel = useCallback(() => {
    if (isRefreshing) {
      return
    }

    resetPull()
  }, [isRefreshing, resetPull])

  return {
    pullDistance,
    isPullReady,
    isPulling,
    isRefreshing,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleTouchCancel,
  }
}
