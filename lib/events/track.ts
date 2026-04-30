"use client"

import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { type PostEventPayload, type PostEventType } from '@/lib/events/types'

const sessionEventKeys = new Set<string>()
const throttledEventTimestamps = new Map<string, number>()

function buildEventKey(postId: string, eventType: PostEventType) {
  return `${postId}:${eventType}`
}

function sendEvent(payload: PostEventPayload) {
  const body = JSON.stringify(payload)

  if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    const blob = new Blob([body], { type: 'application/json' })
    if (navigator.sendBeacon('/api/post-events', blob)) {
      return
    }
  }

  void fetch('/api/post-events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => {})
}

export function hasTrackedPostEvent(postId: string, eventType: PostEventType) {
  return sessionEventKeys.has(buildEventKey(postId, eventType))
}

export function trackPostEvent(
  payload: PostEventPayload,
  options?: {
    oncePerSession?: boolean
    minIntervalMs?: number
  },
) {
  if (typeof window === 'undefined') {
    return
  }

  const eventKey = buildEventKey(payload.postId, payload.eventType)
  const now = Date.now()
  const minIntervalMs = options?.minIntervalMs ?? 0
  const lastSentAt = throttledEventTimestamps.get(eventKey) ?? 0

  if (options?.oncePerSession && sessionEventKeys.has(eventKey)) {
    return
  }

  if (minIntervalMs > 0 && now - lastSentAt < minIntervalMs) {
    return
  }

  throttledEventTimestamps.set(eventKey, now)

  if (options?.oncePerSession) {
    sessionEventKeys.add(eventKey)
  }

  sendEvent(payload)
}

export function usePostVisibilityTracking(
  postId: string,
  ref: RefObject<HTMLElement | null>,
  enabled: boolean,
) {
  const view2TimerRef = useRef<number | null>(null)
  const view5TimerRef = useRef<number | null>(null)

  useEffect(() => {
    if (!enabled || typeof IntersectionObserver === 'undefined') {
      return
    }

    const element = ref.current
    if (!element) {
      return
    }

    const clearTimers = () => {
      if (view2TimerRef.current !== null) {
        window.clearTimeout(view2TimerRef.current)
        view2TimerRef.current = null
      }

      if (view5TimerRef.current !== null) {
        window.clearTimeout(view5TimerRef.current)
        view5TimerRef.current = null
      }
    }

    const scheduleViewEvents = () => {
      if (!hasTrackedPostEvent(postId, 'view_2s')) {
        view2TimerRef.current = window.setTimeout(() => {
          view2TimerRef.current = null
          if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
            return
          }
          trackPostEvent({ postId, eventType: 'view_2s', value: 2 }, { oncePerSession: true })
        }, 2_000)
      }

      if (!hasTrackedPostEvent(postId, 'view_5s')) {
        view5TimerRef.current = window.setTimeout(() => {
          view5TimerRef.current = null
          if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
            return
          }
          trackPostEvent({ postId, eventType: 'view_5s', value: 5 }, { oncePerSession: true })
        }, 5_000)
      }
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (!entry) {
          return
        }

        const isVisible = entry.isIntersecting && entry.intersectionRatio >= 0.6
        if (!isVisible) {
          clearTimers()
          return
        }

        trackPostEvent({ postId, eventType: 'impression' }, { oncePerSession: true })
        scheduleViewEvents()
      },
      {
        threshold: [0, 0.6],
      },
    )

    observer.observe(element)

    return () => {
      clearTimers()
      observer.disconnect()
    }
  }, [enabled, postId, ref])
}
