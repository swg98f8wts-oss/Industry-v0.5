"use client"

import UserAvatar from "@/components/user-avatar"
import { BackIcon } from "@/components/icons"
import type { AppNotification } from "@/lib/types"

export default function NotificationsScreen({
  notifications,
  isClearingNotifications,
  dateLocale,
  onBack,
  onClear,
  onOpenNotification,
  t,
}: {
  notifications: AppNotification[]
  isClearingNotifications: boolean
  dateLocale: string
  onBack: () => void
  onClear: () => void
  onOpenNotification: (notification: AppNotification) => void
  t: (key: string, params?: Record<string, string | number>) => string
}) {
  return (
    <>
      <div style={{
        position: "sticky",
        top: 0,
        zIndex: 100,
        background: "var(--ui-bg-glass)",
        backdropFilter: "blur(18px)",
        borderBottom: "1px solid var(--ui-border)",
        padding: "0 20px",
      }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "12px", padding: "14px 0" }}>
          <button
            onClick={onBack}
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
            <BackIcon size={18} />
          </button>
          <div style={{ flex: 1, fontSize: "17px", fontWeight: 800, letterSpacing: "-0.5px", textAlign: "center" }}>
            {t("notifications")}
          </div>
          <button
            type="button"
            onClick={onClear}
            disabled={notifications.length === 0 || isClearingNotifications}
            style={{
              minWidth: "78px",
              height: "32px",
              padding: "0 12px",
              borderRadius: "999px",
              border: "1px solid var(--ui-border-strongest)",
              background: "transparent",
              color: notifications.length === 0 || isClearingNotifications ? "var(--ui-muted-2)" : "var(--ui-text)",
              cursor: notifications.length === 0 || isClearingNotifications ? "default" : "pointer",
              fontFamily: "var(--font-sans)",
              fontSize: "12px",
              fontWeight: 700,
              opacity: notifications.length === 0 || isClearingNotifications ? 0.6 : 1,
            }}
          >
            {isClearingNotifications ? t("clearing") : t("clearAll")}
          </button>
        </div>
      </div>
      <div>
        {notifications.length === 0 ? (
          <div style={{ padding: "60px 20px", textAlign: "center", color: "var(--ui-muted-2)", fontSize: "15px" }}>
            {t("notificationsEmpty")}
          </div>
        ) : (
          notifications.map((notification) => {
            const actionText = notification.type === "follow"
              ? t("followedYou")
              : notification.type === "like"
                ? t("likedYourPost")
                : notification.type === "comment"
                  ? t("commentedOnYourPost")
                  : notification.type === "mention"
                    ? t("mentionedYou")
                    : notification.type === "security_email_changed"
                      ? t("securityEmailChanged")
                      : t("securityPasswordChanged")
            const preview = notification.comment_preview || notification.post_preview || ""

            return (
              <button
                key={notification.id}
                type="button"
                onClick={() => onOpenNotification(notification)}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "flex-start",
                  gap: "12px",
                  padding: "16px 20px",
                  border: "none",
                  borderBottom: "1px solid var(--ui-border)",
                  background: notification.read_at ? "transparent" : "var(--ui-surface-1)",
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <div style={{ position: "relative", flexShrink: 0 }}>
                  <UserAvatar
                    src={notification.actor.avatar_url}
                    initials={notification.actor.avatar_initials}
                    color={notification.actor.avatar_color}
                    size={42}
                    alt={notification.actor.display_name}
                  />
                  {!notification.read_at && (
                    <span
                      style={{
                        position: "absolute",
                        top: "-2px",
                        right: "-2px",
                        width: "10px",
                        height: "10px",
                        borderRadius: "50%",
                        background: "var(--ui-primary)",
                        boxShadow: "0 0 0 2px var(--ui-bg)",
                      }}
                    />
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: "14px", lineHeight: 1.5, marginBottom: "4px" }}>
                    <strong>{notification.actor.display_name}</strong>{" "}
                    <span style={{ color: "var(--ui-muted)", fontFamily: "var(--font-mono)" }}>
                      @{notification.actor.username}
                    </span>{" "}
                    <span>{actionText}</span>
                  </div>
                  {preview && (
                    <div style={{ fontSize: "13px", lineHeight: 1.5, color: "var(--ui-muted)", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                      {preview.length > 90 ? `${preview.slice(0, 90).trimEnd()}...` : preview}
                    </div>
                  )}
                  <div style={{ marginTop: "6px", fontSize: "11px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)" }}>
                    {new Date(notification.created_at).toLocaleString(dateLocale, {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </div>
                </div>
              </button>
            )
          })
        )}
      </div>
    </>
  )
}
