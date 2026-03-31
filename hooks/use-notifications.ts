"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import useSWR from "swr"

import { fetcher } from "@/components/app/shared"
import type { NotificationMode } from "@/components/app/types"
import type { AppNotification, User } from "@/lib/types"

type NotificationSettingsResponse = {
  mode: NotificationMode
  accounts: User[]
}

type NotificationsResponse = {
  notifications: AppNotification[]
  unread_count: number
}

type UnreadNotificationsResponse = {
  unread_count: number
}

export function useNotifications({
  authed,
  page,
  deferUnreadUntilSettled = false,
}: {
  authed: boolean | null
  page: "home" | "search" | "compose" | "likes" | "profile" | "notifications" | "settings"
  deferUnreadUntilSettled?: boolean
}) {
  const [isClearingNotifications, setIsClearingNotifications] = useState(false)
  const [savingNotificationMode, setSavingNotificationMode] = useState<NotificationMode | null>(null)
  const [pendingNotificationAccounts, setPendingNotificationAccounts] = useState<Record<string, boolean>>({})
  const [homeUnreadReady, setHomeUnreadReady] = useState(!deferUnreadUntilSettled)
  const notificationsReadInFlightRef = useRef(false)
  const shouldLoadNotificationSettings = authed && page === "settings"
  const shouldLoadUnreadNotifications = authed && (page !== "home" || homeUnreadReady)
  const shouldLoadNotificationsPage = authed && page === "notifications"

  useEffect(() => {
    if (page !== "home" || !deferUnreadUntilSettled) {
      setHomeUnreadReady(true)
      return
    }

    if (authed !== true) {
      setHomeUnreadReady(false)
      return
    }
  }, [authed, deferUnreadUntilSettled, page])

  const { data: notificationSettingsData, mutate: mutateNotificationSettings } = useSWR<NotificationSettingsResponse>(
    shouldLoadNotificationSettings ? "/api/settings/notifications" : null,
    fetcher,
    {
      dedupingInterval: 10000,
      revalidateOnFocus: false,
    },
  )
  const { data: notificationsData, mutate: mutateNotifications } = useSWR<NotificationsResponse>(
    shouldLoadNotificationsPage ? "/api/notifications" : null,
    fetcher,
    {
      refreshInterval: 0,
      revalidateOnFocus: false,
    },
  )
  const { data: unreadNotificationsData, mutate: mutateUnreadNotifications } = useSWR<UnreadNotificationsResponse>(
    shouldLoadUnreadNotifications ? "/api/notifications/unread" : null,
    fetcher,
    {
      refreshInterval: 0,
      revalidateOnFocus: false,
    },
  )

  useEffect(() => {
    if (page !== "notifications" || authed !== true) return

    const hasUnreadNotifications = (notificationsData?.notifications || []).some((notification) => !notification.read_at)
    const unreadCount = Number(unreadNotificationsData?.unread_count ?? notificationsData?.unread_count ?? 0)

    if (!hasUnreadNotifications && unreadCount === 0) return
    if (notificationsReadInFlightRef.current) return

    const readAt = new Date().toISOString()
    notificationsReadInFlightRef.current = true
    void mutateUnreadNotifications({ unread_count: 0 }, false)
    void mutateNotifications(
      (prev) => prev ? {
        ...prev,
        unread_count: 0,
        notifications: prev.notifications.map((notification) => ({
          ...notification,
          read_at: notification.read_at || readAt,
        })),
      } : prev,
      false,
    )

    fetch("/api/notifications/read", { method: "POST" })
      .then(() => {
        void mutateUnreadNotifications()
        void mutateNotifications()
      })
      .catch((error) => {
        console.error("Failed to mark notifications as read:", error)
      })
      .finally(() => {
        notificationsReadInFlightRef.current = false
      })
  }, [
    authed,
    mutateNotifications,
    mutateUnreadNotifications,
    notificationsData?.notifications,
    notificationsData?.unread_count,
    page,
    unreadNotificationsData?.unread_count,
  ])

  const clearNotifications = useCallback(async () => {
    if (isClearingNotifications) return

    const previousNotifications = notificationsData
    const previousUnread = unreadNotificationsData

    setIsClearingNotifications(true)
    void mutateNotifications({ notifications: [], unread_count: 0 }, false)
    void mutateUnreadNotifications({ unread_count: 0 }, false)

    try {
      const res = await fetch("/api/notifications", { method: "DELETE" })
      if (!res.ok) {
        throw new Error("Failed to clear notifications")
      }

      await Promise.all([mutateNotifications(), mutateUnreadNotifications()])
    } catch (error) {
      console.error("Failed to clear notifications:", error)
      void mutateNotifications(previousNotifications, false)
      void mutateUnreadNotifications(previousUnread, false)
    } finally {
      setIsClearingNotifications(false)
    }
  }, [
    isClearingNotifications,
    mutateNotifications,
    mutateUnreadNotifications,
    notificationsData,
    unreadNotificationsData,
  ])

  const changeNotificationMode = useCallback(async (mode: NotificationMode) => {
    if (!notificationSettingsData || savingNotificationMode) return

    setSavingNotificationMode(mode)

    try {
      await mutateNotificationSettings(
        async (prev) => {
          const optimistic = { mode, accounts: prev?.accounts || [] }
          const res = await fetch("/api/settings/notifications", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode }),
          })
          const data = await res.json().catch(() => null)

          if (!res.ok) {
            throw new Error("Failed to update notification mode")
          }

          return {
            mode: typeof data?.mode === "string" ? data.mode as NotificationMode : optimistic.mode,
            accounts: Array.isArray(data?.accounts) ? data.accounts as User[] : optimistic.accounts,
          }
        },
        {
          optimisticData: (prev) => ({
            mode,
            accounts: prev?.accounts || [],
          }),
          rollbackOnError: true,
          revalidate: false,
        },
      )
    } finally {
      setSavingNotificationMode(null)
    }
  }, [mutateNotificationSettings, notificationSettingsData, savingNotificationMode])

  const notificationMode = notificationSettingsData?.mode || "enabled"

  const toggleNotificationAccount = useCallback(async (targetUserId: string, enabled: boolean) => {
    if (!notificationSettingsData || pendingNotificationAccounts[targetUserId]) return

    setPendingNotificationAccounts((current) => ({ ...current, [targetUserId]: true }))

    try {
      await mutateNotificationSettings(
        async (prev) => {
          const accounts = (prev?.accounts || []).map((account) =>
            account.id === targetUserId ? { ...account, enabled } : account,
          )

          const res = await fetch("/api/settings/notifications", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ targetUserId, enabled }),
          })
          const data = await res.json().catch(() => null)

          if (!res.ok) {
            throw new Error("Failed to update notification account")
          }

          return {
            mode: typeof data?.mode === "string" ? data.mode as NotificationMode : (prev?.mode || notificationMode),
            accounts: Array.isArray(data?.accounts) ? data.accounts as User[] : accounts,
          }
        },
        {
          optimisticData: (prev) => ({
            mode: prev?.mode || notificationMode,
            accounts: (prev?.accounts || []).map((account) =>
              account.id === targetUserId ? { ...account, enabled } : account,
            ),
          }),
          rollbackOnError: true,
          revalidate: false,
        },
      )
    } finally {
      setPendingNotificationAccounts((current) => {
        const next = { ...current }
        delete next[targetUserId]
        return next
      })
    }
  }, [mutateNotificationSettings, notificationMode, notificationSettingsData, pendingNotificationAccounts])

  return {
    notificationSettingsData,
    notificationsData,
    unreadNotificationsData,
    mutateNotifications,
    mutateUnreadNotifications,
    notificationMode,
    notificationAccounts: notificationSettingsData?.accounts || [],
    notifications: notificationsData?.notifications || [],
    unreadNotificationsCount: Number(unreadNotificationsData?.unread_count ?? notificationsData?.unread_count ?? 0),
    isClearingNotifications,
    clearNotifications,
    savingNotificationMode,
    changeNotificationMode,
    pendingNotificationAccounts,
    toggleNotificationAccount,
  }
}
