"use client"

import type { Locale } from "@/lib/i18n"
import UserAvatar from "@/components/user-avatar"
import { BackIcon } from "@/components/icons"
import type { SettingsTab } from "@/components/app/types"
import type { User } from "@/lib/types"

type PrivacySettings = {
  privateAccount: boolean
  allowMessages: boolean
}

export default function SettingsScreen({
  isRussian,
  settingsTab,
  theme,
  language,
  privacy,
  notificationSettingsReady,
  notificationMode,
  notificationAccounts,
  savingNotificationMode,
  pendingNotificationAccounts,
  pendingFollowRequests,
  resolvingFollowRequests,
  emailDraft,
  emailCurrentPassword,
  passwordCurrent,
  passwordNext,
  emailVerificationPending,
  emailVerificationMaskedEmail,
  emailVerificationCode,
  verifyingEmailChange,
  resendingEmailChange,
  passwordVerificationPending,
  passwordVerificationMaskedEmail,
  passwordVerificationCode,
  verifyingPasswordChange,
  resendingPasswordChange,
  savingEmail,
  savingPassword,
  loggingOutAllDevices,
  onBack,
  onSetSettingsTab,
  onSetTheme,
  onSetLanguage,
  onChangeNotificationMode,
  onToggleNotificationAccount,
  onSetPrivacy,
  onResolveFollowRequest,
  onSetEmailDraft,
  onSetEmailCurrentPassword,
  onSetPasswordCurrent,
  onSetPasswordNext,
  onSetEmailVerificationCode,
  onVerifyEmailChange,
  onResendEmailChange,
  onSetPasswordVerificationCode,
  onVerifyPasswordChange,
  onResendPasswordChange,
  onUpdateEmail,
  onUpdatePassword,
  onLogout,
  onLogoutAllDevices,
  onDeleteAccount,
  t,
}: {
  isRussian: boolean
  settingsTab: SettingsTab
  theme: "dark" | "light"
  language: Locale
  privacy: PrivacySettings
  notificationSettingsReady: boolean
  notificationMode: "off" | "enabled" | "all" | "selected"
  notificationAccounts: User[]
  savingNotificationMode: "off" | "enabled" | "all" | "selected" | null
  pendingNotificationAccounts: Record<string, boolean>
  pendingFollowRequests: User[]
  resolvingFollowRequests: Record<string, boolean>
  emailDraft: string
  emailCurrentPassword: string
  passwordCurrent: string
  passwordNext: string
  emailVerificationPending: boolean
  emailVerificationMaskedEmail: string
  emailVerificationCode: string
  verifyingEmailChange: boolean
  resendingEmailChange: boolean
  passwordVerificationPending: boolean
  passwordVerificationMaskedEmail: string
  passwordVerificationCode: string
  verifyingPasswordChange: boolean
  resendingPasswordChange: boolean
  savingEmail: boolean
  savingPassword: boolean
  loggingOutAllDevices: boolean
  onBack: () => void
  onSetSettingsTab: (tab: SettingsTab) => void
  onSetTheme: (theme: "dark" | "light") => void
  onSetLanguage: (language: Locale) => void
  onChangeNotificationMode: (mode: "off" | "enabled" | "all" | "selected") => void
  onToggleNotificationAccount: (userId: string, enabled: boolean) => void
  onSetPrivacy: (value: PrivacySettings | ((current: PrivacySettings) => PrivacySettings)) => void
  onResolveFollowRequest: (userId: string, action: "approve" | "decline") => void
  onSetEmailDraft: (value: string) => void
  onSetEmailCurrentPassword: (value: string) => void
  onSetPasswordCurrent: (value: string) => void
  onSetPasswordNext: (value: string) => void
  onSetEmailVerificationCode: (value: string) => void
  onVerifyEmailChange: () => void
  onResendEmailChange: () => void
  onSetPasswordVerificationCode: (value: string) => void
  onVerifyPasswordChange: () => void
  onResendPasswordChange: () => void
  onUpdateEmail: () => void
  onUpdatePassword: () => void
  onLogout: () => void
  onLogoutAllDevices: () => void
  onDeleteAccount: () => void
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
            <BackIcon size={16} />
          </button>
          <div style={{ flex: 1, fontSize: "17px", fontWeight: 800, letterSpacing: "-0.5px", textAlign: "center" }}>{t("settings")}</div>
          <div style={{ width: 32 }} />
        </div>
      </div>

      <div style={{ padding: "16px 20px 90px", display: "flex", flexDirection: "column", gap: "16px" }}>
        <div style={{ display: "flex", gap: "8px", overflowX: "auto", paddingBottom: "2px" }}>
          {([
            ["appearance", t("appearance")],
            ["notifications", t("notifications")],
            ["privacy", t("privacy")],
            ["account", t("account")],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => onSetSettingsTab(key)}
              style={{
                padding: isRussian ? "9px 12px" : "9px 14px",
                borderRadius: "999px",
                border: "1px solid var(--ui-border)",
                background: settingsTab === key ? "var(--ui-panel-strong)" : "transparent",
                color: settingsTab === key ? "var(--ui-text)" : "var(--ui-muted)",
                fontFamily: "var(--font-sans)",
                fontSize: "13px",
                fontWeight: 700,
                cursor: "pointer",
                whiteSpace: "nowrap",
                flex: "0 0 auto",
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {settingsTab === "appearance" && (
          <>
            <div style={{
              border: "1px solid var(--ui-border)",
              borderRadius: "16px",
              background: "var(--ui-panel)",
              padding: "14px",
            }}
            >
              <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--ui-muted)", marginBottom: "10px", letterSpacing: "0.4px" }}>
                {t("appearance")}
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
                <div style={{ fontSize: "14px", fontWeight: 700 }}>{t("theme")}</div>
                <div style={{
                  display: "flex",
                  gap: "6px",
                  padding: "4px",
                  borderRadius: "999px",
                  border: "1px solid var(--ui-border)",
                  background: "var(--ui-surface)",
                }}
                >
                  <button
                    onClick={() => onSetTheme("dark")}
                    style={{
                      padding: "6px 12px",
                      borderRadius: "999px",
                      border: "none",
                      cursor: "pointer",
                      background: theme === "dark" ? "var(--ui-panel-strong)" : "transparent",
                      color: theme === "dark" ? "var(--ui-text)" : "var(--ui-muted)",
                      fontFamily: "var(--font-sans)",
                      fontWeight: 700,
                      fontSize: "12px",
                    }}
                  >
                    {t("dark")}
                  </button>
                  <button
                    onClick={() => onSetTheme("light")}
                    style={{
                      padding: "6px 12px",
                      borderRadius: "999px",
                      border: "none",
                      cursor: "pointer",
                      background: theme === "light" ? "var(--ui-panel-strong)" : "transparent",
                      color: theme === "light" ? "var(--ui-text)" : "var(--ui-muted)",
                      fontFamily: "var(--font-sans)",
                      fontWeight: 700,
                      fontSize: "12px",
                    }}
                  >
                    {t("light")}
                  </button>
                </div>
              </div>
            </div>

            <div style={{
              border: "1px solid var(--ui-border)",
              borderRadius: "16px",
              background: "var(--ui-panel)",
              padding: "14px",
            }}
            >
              <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--ui-muted)", marginBottom: "10px", letterSpacing: "0.4px" }}>
                {t("language")}
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
                <div style={{ fontSize: "14px", fontWeight: 700 }}>{t("appLanguage")}</div>
                <select
                  value={language}
                  onChange={(event) => onSetLanguage(event.target.value as Locale)}
                  style={{
                    padding: "8px 12px",
                    borderRadius: "10px",
                    border: "1px solid var(--ui-border-stronger)",
                    background: "var(--ui-surface)",
                    color: "var(--ui-text)",
                    fontFamily: "var(--font-sans)",
                    fontSize: "13px",
                    fontWeight: 600,
                    outline: "none",
                  }}
                >
                  <option value="en">English</option>
                  <option value="ru">Русский</option>
                </select>
              </div>
            </div>
          </>
        )}

        {settingsTab === "notifications" && (
          <>
            {!notificationSettingsReady && (
              <div style={{ fontSize: "13px", color: "var(--ui-muted)" }}>
                {t("loading")}
              </div>
            )}
            <div style={{
              border: "1px solid var(--ui-border)",
              borderRadius: "16px",
              background: "var(--ui-panel)",
              padding: "14px",
            }}
            >
              <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--ui-muted)", marginBottom: "10px", letterSpacing: "0.4px" }}>
                {t("notificationsMode")}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {([
                  ["off", t("notificationsOff")],
                  ["enabled", t("notificationsEnabled")],
                  ["all", t("notificationsAll")],
                  ["selected", t("notificationsSelected")],
                ] as const).map(([mode, label]) => (
                  <button
                    key={mode}
                    onClick={() => onChangeNotificationMode(mode)}
                    disabled={!notificationSettingsReady || savingNotificationMode !== null}
                    style={{
                      width: "100%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "12px",
                      padding: "12px 14px",
                      borderRadius: "14px",
                      border: "1px solid var(--ui-border-stronger)",
                      background: notificationMode === mode ? "var(--ui-surface-2)" : "transparent",
                      color: "var(--ui-text)",
                      cursor: !notificationSettingsReady || savingNotificationMode !== null ? "not-allowed" : "pointer",
                      textAlign: "left",
                      opacity: !notificationSettingsReady || savingNotificationMode !== null ? 0.6 : 1,
                    }}
                  >
                    <span style={{ fontSize: "14px", fontWeight: 700 }}>{label}</span>
                    <span style={{
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      background: notificationMode === mode ? "var(--ui-primary)" : "var(--ui-border-stronger)",
                    }}
                    />
                  </button>
                ))}
              </div>
            </div>

            {notificationMode === "selected" && (
              <div style={{
                border: "1px solid var(--ui-border)",
                borderRadius: "16px",
                background: "var(--ui-panel)",
                padding: "14px",
              }}
              >
                <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--ui-muted)", marginBottom: "10px", letterSpacing: "0.4px" }}>
                  {t("notifications")}
                </div>
                {notificationAccounts.length === 0 ? (
                  <div style={{ fontSize: "13px", color: "var(--ui-muted)" }}>
                    {t("noFollowedAccounts")}
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    {notificationAccounts.map((account) => (
                      <div
                        key={account.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "12px",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                          <UserAvatar
                            src={account.avatar_url}
                            initials={account.avatar_initials}
                            color={account.avatar_color}
                            size={36}
                            alt={account.display_name}
                          />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: "14px", fontWeight: 700 }}>{account.display_name}</div>
                            <div style={{ fontSize: "12px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)" }}>
                              @{account.username}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onToggleNotificationAccount(account.id, !account.enabled)}
                          disabled={!notificationSettingsReady || Boolean(pendingNotificationAccounts[account.id]) || savingNotificationMode !== null}
                          style={{
                            width: 46,
                            height: 26,
                            borderRadius: "999px",
                            border: "1px solid var(--ui-border-strong)",
                            background: account.enabled ? "var(--ui-primary)" : "var(--ui-surface)",
                            padding: 0,
                            position: "relative",
                            cursor: !notificationSettingsReady || Boolean(pendingNotificationAccounts[account.id]) || savingNotificationMode !== null ? "not-allowed" : "pointer",
                            opacity: !notificationSettingsReady || Boolean(pendingNotificationAccounts[account.id]) || savingNotificationMode !== null ? 0.55 : 1,
                          }}
                        >
                          <span
                            style={{
                              position: "absolute",
                              top: 2,
                              left: account.enabled ? 24 : 2,
                              width: 20,
                              height: 20,
                              borderRadius: "50%",
                              background: "#fff",
                              boxShadow: "0 2px 6px var(--ui-shadow)",
                              transition: "left 0.2s ease",
                            }}
                          />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {settingsTab === "privacy" && (
          <div style={{
            border: "1px solid var(--ui-border)",
            borderRadius: "16px",
            background: "var(--ui-panel)",
            padding: "14px",
          }}
          >
            <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--ui-muted)", marginBottom: "10px", letterSpacing: "0.4px" }}>
              {t("privacy")}
            </div>
            <div style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              padding: "10px 0",
              borderBottom: "1px solid var(--ui-border)",
            }}
            >
              <div>
                <div style={{ fontSize: "14px", fontWeight: 700 }}>{t("privateAccount")}</div>
                <div style={{ fontSize: "12px", color: "var(--ui-muted)" }}>{t("privateAccountDesc")}</div>
              </div>
              <button
                type="button"
                aria-label="Toggle private account"
                onClick={() => onSetPrivacy((current) => ({ ...current, privateAccount: !current.privateAccount }))}
                style={{
                  width: 46,
                  height: 26,
                  borderRadius: "999px",
                  border: "1px solid var(--ui-border-strong)",
                  background: privacy.privateAccount ? "var(--ui-primary)" : "var(--ui-surface)",
                  padding: 0,
                  position: "relative",
                  cursor: "pointer",
                }}
              >
                <span
                  style={{
                    position: "absolute",
                    top: 2,
                    left: privacy.privateAccount ? 24 : 2,
                    width: 20,
                    height: 20,
                    borderRadius: "50%",
                    background: "#fff",
                    boxShadow: "0 2px 6px var(--ui-shadow)",
                    transition: "left 0.2s ease",
                  }}
                />
              </button>
            </div>
            <div style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              padding: "10px 0",
            }}
            >
              <div>
                <div style={{ fontSize: "14px", fontWeight: 700 }}>{t("directMessages")}</div>
                <div style={{ fontSize: "12px", color: "var(--ui-muted)" }}>{t("directMessagesDesc")}</div>
              </div>
              <button
                type="button"
                aria-label="Toggle direct messages"
                onClick={() => onSetPrivacy((current) => ({ ...current, allowMessages: !current.allowMessages }))}
                style={{
                  width: 46,
                  height: 26,
                  borderRadius: "999px",
                  border: "1px solid var(--ui-border-strong)",
                  background: privacy.allowMessages ? "var(--ui-primary)" : "var(--ui-surface)",
                  padding: 0,
                  position: "relative",
                  cursor: "pointer",
                }}
              >
                <span
                  style={{
                    position: "absolute",
                    top: 2,
                    left: privacy.allowMessages ? 24 : 2,
                    width: 20,
                    height: 20,
                    borderRadius: "50%",
                    background: "#fff",
                    boxShadow: "0 2px 6px var(--ui-shadow)",
                    transition: "left 0.2s ease",
                  }}
                />
              </button>
            </div>
            {privacy.privateAccount && (
              <div style={{ marginTop: "14px", paddingTop: "14px", borderTop: "1px solid var(--ui-border)" }}>
                <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--ui-muted)", marginBottom: "10px", letterSpacing: "0.4px" }}>
                  {t("pendingFollowRequests")}
                </div>
                {pendingFollowRequests.length === 0 ? (
                  <div style={{ fontSize: "13px", color: "var(--ui-muted)" }}>
                    {t("noPendingFollowRequests")}
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    {pendingFollowRequests.map((account) => (
                      <div
                        key={account.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "12px",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                          <UserAvatar
                            src={account.avatar_url}
                            initials={account.avatar_initials}
                            color={account.avatar_color}
                            size={36}
                            alt={account.display_name}
                          />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: "14px", fontWeight: 700 }}>{account.display_name}</div>
                            <div style={{ fontSize: "12px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)" }}>
                              @{account.username}
                            </div>
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                          <button
                            type="button"
                            onClick={() => onResolveFollowRequest(account.id, "approve")}
                            disabled={Boolean(resolvingFollowRequests[account.id])}
                            style={{
                              padding: "7px 12px",
                              borderRadius: "999px",
                              border: "none",
                              background: "var(--ui-primary)",
                              color: "#fff",
                              fontFamily: "var(--font-sans)",
                              fontSize: "12px",
                              fontWeight: 700,
                              cursor: resolvingFollowRequests[account.id] ? "default" : "pointer",
                              opacity: resolvingFollowRequests[account.id] ? 0.7 : 1,
                            }}
                          >
                            {t("approve")}
                          </button>
                          <button
                            type="button"
                            onClick={() => onResolveFollowRequest(account.id, "decline")}
                            disabled={Boolean(resolvingFollowRequests[account.id])}
                            style={{
                              padding: "7px 12px",
                              borderRadius: "999px",
                              border: "1px solid var(--ui-border-strongest)",
                              background: "transparent",
                              color: "var(--ui-text)",
                              fontFamily: "var(--font-sans)",
                              fontSize: "12px",
                              fontWeight: 700,
                              cursor: resolvingFollowRequests[account.id] ? "default" : "pointer",
                              opacity: resolvingFollowRequests[account.id] ? 0.7 : 1,
                            }}
                          >
                            {t("decline")}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {settingsTab === "account" && (
          <>
            <div style={{
              border: "1px solid var(--ui-border)",
              borderRadius: "16px",
              background: "var(--ui-panel)",
              padding: "14px",
            }}
            >
              <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--ui-muted)", marginBottom: "10px", letterSpacing: "0.4px" }}>
                {t("changeEmail")}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                <input
                  type="email"
                  value={emailDraft}
                  onChange={(event) => onSetEmailDraft(event.target.value)}
                  placeholder={t("email")}
                  style={{
                    width: "100%",
                    padding: "12px 14px",
                    borderRadius: "12px",
                    border: "1px solid var(--ui-border-stronger)",
                    background: "var(--ui-surface-2)",
                    color: "var(--ui-text)",
                    fontSize: "15px",
                    fontFamily: "var(--font-sans)",
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />
                <input
                  type="password"
                  value={emailCurrentPassword}
                  onChange={(event) => onSetEmailCurrentPassword(event.target.value)}
                  placeholder={t("currentPassword")}
                  style={{
                    width: "100%",
                    padding: "12px 14px",
                    borderRadius: "12px",
                    border: "1px solid var(--ui-border-stronger)",
                    background: "var(--ui-surface-2)",
                    color: "var(--ui-text)",
                    fontSize: "15px",
                    fontFamily: "var(--font-sans)",
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />
                <button
                  onClick={onUpdateEmail}
                  disabled={!emailDraft.trim() || !emailCurrentPassword || savingEmail}
                  style={{
                    alignSelf: "flex-start",
                    padding: "9px 16px",
                    borderRadius: "999px",
                    border: "none",
                    background: "var(--ui-primary)",
                    color: "#fff",
                    fontFamily: "var(--font-sans)",
                    fontSize: "13px",
                    fontWeight: 700,
                    cursor: "pointer",
                    opacity: emailDraft.trim() && emailCurrentPassword && !savingEmail ? 1 : 0.45,
                  }}
                >
                  {savingEmail ? "..." : t("updateEmail")}
                </button>
                {emailVerificationPending && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginTop: "4px" }}>
                    <div style={{ fontSize: "12px", color: "var(--ui-muted)" }}>
                      {t("emailChangeCodeHint", { email: emailVerificationMaskedEmail })}
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={emailVerificationCode}
                      onChange={(event) => onSetEmailVerificationCode(event.target.value)}
                      placeholder="123456"
                      style={{
                        width: "100%",
                        padding: "12px 14px",
                        borderRadius: "12px",
                        border: "1px solid var(--ui-border-stronger)",
                        background: "var(--ui-surface-2)",
                        color: "var(--ui-text)",
                        fontSize: "15px",
                        fontFamily: "var(--font-sans)",
                        outline: "none",
                        boxSizing: "border-box",
                      }}
                    />
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                      <button
                        onClick={onVerifyEmailChange}
                        disabled={emailVerificationCode.trim().length !== 6 || verifyingEmailChange}
                        style={{
                          alignSelf: "flex-start",
                          padding: "9px 16px",
                          borderRadius: "999px",
                          border: "none",
                          background: "var(--ui-primary)",
                          color: "#fff",
                          fontFamily: "var(--font-sans)",
                          fontSize: "13px",
                          fontWeight: 700,
                          cursor: "pointer",
                          opacity: emailVerificationCode.trim().length === 6 && !verifyingEmailChange ? 1 : 0.45,
                        }}
                      >
                        {verifyingEmailChange ? "..." : t("verifyEmailChange")}
                      </button>
                      <button
                        type="button"
                        onClick={onResendEmailChange}
                        disabled={resendingEmailChange}
                        style={{
                          padding: "9px 16px",
                          borderRadius: "999px",
                          border: "1px solid var(--ui-border-strongest)",
                          background: "transparent",
                          color: "var(--ui-text)",
                          fontFamily: "var(--font-sans)",
                          fontSize: "13px",
                          fontWeight: 700,
                          cursor: resendingEmailChange ? "default" : "pointer",
                          opacity: resendingEmailChange ? 0.6 : 1,
                        }}
                      >
                        {resendingEmailChange ? "..." : t("resendVerificationCode")}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div style={{
              border: "1px solid var(--ui-border)",
              borderRadius: "16px",
              background: "var(--ui-panel)",
              padding: "14px",
            }}
            >
              <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--ui-muted)", marginBottom: "10px", letterSpacing: "0.4px" }}>
                {t("changePassword")}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                <input
                  type="password"
                  value={passwordCurrent}
                  onChange={(event) => onSetPasswordCurrent(event.target.value)}
                  placeholder={t("currentPassword")}
                  style={{
                    width: "100%",
                    padding: "12px 14px",
                    borderRadius: "12px",
                    border: "1px solid var(--ui-border-stronger)",
                    background: "var(--ui-surface-2)",
                    color: "var(--ui-text)",
                    fontSize: "15px",
                    fontFamily: "var(--font-sans)",
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />
                <input
                  type="password"
                  value={passwordNext}
                  onChange={(event) => onSetPasswordNext(event.target.value)}
                  placeholder={t("newPassword")}
                  style={{
                    width: "100%",
                    padding: "12px 14px",
                    borderRadius: "12px",
                    border: "1px solid var(--ui-border-stronger)",
                    background: "var(--ui-surface-2)",
                    color: "var(--ui-text)",
                    fontSize: "15px",
                    fontFamily: "var(--font-sans)",
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />
                <button
                  onClick={onUpdatePassword}
                  disabled={!passwordCurrent || !passwordNext || savingPassword}
                  style={{
                    alignSelf: "flex-start",
                    padding: "9px 16px",
                    borderRadius: "999px",
                    border: "none",
                    background: "var(--ui-primary)",
                    color: "#fff",
                    fontFamily: "var(--font-sans)",
                    fontSize: "13px",
                    fontWeight: 700,
                    cursor: "pointer",
                    opacity: passwordCurrent && passwordNext && !savingPassword ? 1 : 0.45,
                  }}
                >
                  {savingPassword ? "..." : t("updatePassword")}
                </button>
                {passwordVerificationPending && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginTop: "4px" }}>
                    <div style={{ fontSize: "12px", color: "var(--ui-muted)" }}>
                      {t("passwordChangeCodeHint", { email: passwordVerificationMaskedEmail })}
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={passwordVerificationCode}
                      onChange={(event) => onSetPasswordVerificationCode(event.target.value)}
                      placeholder="123456"
                      style={{
                        width: "100%",
                        padding: "12px 14px",
                        borderRadius: "12px",
                        border: "1px solid var(--ui-border-stronger)",
                        background: "var(--ui-surface-2)",
                        color: "var(--ui-text)",
                        fontSize: "15px",
                        fontFamily: "var(--font-sans)",
                        outline: "none",
                        boxSizing: "border-box",
                      }}
                    />
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                      <button
                        onClick={onVerifyPasswordChange}
                        disabled={passwordVerificationCode.trim().length !== 6 || verifyingPasswordChange}
                        style={{
                          alignSelf: "flex-start",
                          padding: "9px 16px",
                          borderRadius: "999px",
                          border: "none",
                          background: "var(--ui-primary)",
                          color: "#fff",
                          fontFamily: "var(--font-sans)",
                          fontSize: "13px",
                          fontWeight: 700,
                          cursor: "pointer",
                          opacity: passwordVerificationCode.trim().length === 6 && !verifyingPasswordChange ? 1 : 0.45,
                        }}
                      >
                        {verifyingPasswordChange ? "..." : t("verifyPasswordChange")}
                      </button>
                      <button
                        type="button"
                        onClick={onResendPasswordChange}
                        disabled={resendingPasswordChange}
                        style={{
                          padding: "9px 16px",
                          borderRadius: "999px",
                          border: "1px solid var(--ui-border-strongest)",
                          background: "transparent",
                          color: "var(--ui-text)",
                          fontFamily: "var(--font-sans)",
                          fontSize: "13px",
                          fontWeight: 700,
                          cursor: resendingPasswordChange ? "default" : "pointer",
                          opacity: resendingPasswordChange ? 0.6 : 1,
                        }}
                      >
                        {resendingPasswordChange ? "..." : t("resendVerificationCode")}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div style={{
              border: "1px solid var(--ui-border)",
              borderRadius: "16px",
              background: "var(--ui-panel)",
              padding: "14px",
            }}
            >
              <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--ui-muted)", marginBottom: "10px", letterSpacing: "0.4px" }}>
                {t("account")}
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button
                  onClick={onLogout}
                  style={{
                    padding: "7px 16px",
                    borderRadius: "100px",
                    border: "1px solid var(--ui-border-strongest)",
                    background: "transparent",
                    color: "var(--ui-danger)",
                    fontFamily: "var(--font-sans)",
                    fontSize: "13px",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {t("logout")}
                </button>
                <button
                  onClick={onLogoutAllDevices}
                  disabled={loggingOutAllDevices}
                  style={{
                    padding: "7px 16px",
                    borderRadius: "100px",
                    border: "1px solid var(--ui-border-strongest)",
                    background: "transparent",
                    color: "var(--ui-text)",
                    fontFamily: "var(--font-sans)",
                    fontSize: "13px",
                    fontWeight: 700,
                    cursor: loggingOutAllDevices ? "default" : "pointer",
                    opacity: loggingOutAllDevices ? 0.6 : 1,
                  }}
                >
                  {loggingOutAllDevices ? t("loggingOutDevices") : t("logoutAllDevices")}
                </button>
                <button
                  onClick={onDeleteAccount}
                  style={{
                    padding: "7px 16px",
                    borderRadius: "100px",
                    border: "1px solid var(--ui-danger)",
                    background: "transparent",
                    color: "var(--ui-danger)",
                    fontFamily: "var(--font-sans)",
                    fontSize: "13px",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {t("deleteAccount")}
                </button>
              </div>
              <div style={{ marginTop: "8px", fontSize: "12px", color: "var(--ui-muted)" }}>
                {t("logoutAllDevicesDesc")} {t("deleteAccountDesc")}
              </div>
            </div>
          </>
        )}
      </div>
    </>
  )
}
