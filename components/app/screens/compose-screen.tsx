"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { AnimatePresence, motion } from "motion/react"
import { Loader2Icon, SparklesIcon } from "lucide-react"

import {
  SHARE_INSIGHT_API_PATH,
  extractFirstHttpUrl,
  type ShareInsightResponse,
  type ShareInsightVariant,
} from "@/lib/ai/share-insight"
import { PostEmbedsBlock, type EmbedUiLabels } from "@/components/post-embeds"
import UserAvatar from "@/components/user-avatar"
import { ImageIcon, XIcon } from "@/components/icons"
import type { FinanceEmbedProvider } from "@/lib/post-embeds"
import type { User } from "@/lib/types"
import type { ComposeMediaDraft } from "@/hooks/use-compose"
import type { Locale } from "@/lib/i18n"

export default function ComposeScreen({
  currentUser,
  draft,
  draftTags,
  mediaFiles,
  mentionRange,
  mentionUsers,
  slashQuery,
  showSlashMenu,
  showPollBuilder,
  pollOptions,
  trimmedPollOptions,
  incompletePoll,
  nearLimit,
  overLimit,
  remaining,
  posting,
  community,
  fileInputRef,
  composeTextareaRef,
  onDraftChange,
  onDraftClick,
  onComposeKeyDown,
  onRemoveDraftTag,
  onRemoveMedia,
  onMentionSelect,
  onSlashActionSelect,
  onPollOptionChange,
  onRemovePollOption,
  onAddPollOption,
  onTogglePollBuilder,
  onFileSelect,
  onPost,
  t,
  locale,
}: {
  currentUser: User
  draft: string
  draftTags: string[]
  mediaFiles: ComposeMediaDraft[]
  mentionRange: { start: number; end: number } | null
  mentionUsers: User[]
  slashQuery: string
  showSlashMenu: boolean
  showPollBuilder: boolean
  pollOptions: string[]
  trimmedPollOptions: string[]
  incompletePoll: boolean
  nearLimit: boolean
  overLimit: boolean
  remaining: number
  posting: boolean
  community?: {
    id: string
    name: string
    visibility: "public" | "restricted" | "private"
  } | null
  fileInputRef: React.RefObject<HTMLInputElement | null>
  composeTextareaRef: React.RefObject<HTMLTextAreaElement | null>
  onDraftChange: (value: string, caretPosition?: number | null) => void
  onDraftClick: (value: string, caretPosition?: number | null) => void
  onComposeKeyDown: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void
  onRemoveDraftTag: (tag: string) => void
  onRemoveMedia: (index: number) => void
  onMentionSelect: (user: User) => void
  onSlashActionSelect: (provider: FinanceEmbedProvider) => void
  onPollOptionChange: (index: number, value: string) => void
  onRemovePollOption: (index: number) => void
  onAddPollOption: () => void
  onTogglePollBuilder: () => void
  onFileSelect: (event: React.ChangeEvent<HTMLInputElement>) => void
  onPost: () => void
  t: (key: string, params?: Record<string, string | number>) => string
  locale: Locale
}) {
  const [shareInsightLoading, setShareInsightLoading] = useState(false)
  const [shareInsightError, setShareInsightError] = useState("")
  const [shareInsightVariants, setShareInsightVariants] = useState<ShareInsightVariant[]>([])
  const [shareInsightSourceDraft, setShareInsightSourceDraft] = useState("")
  const canPost = (draft.trim().length > 0 || mediaFiles.length > 0 || trimmedPollOptions.length >= 2) && !overLimit && !incompletePoll && !posting
  const shareInsightUrl = useMemo(() => extractFirstHttpUrl(draft), [draft])
  const canRequestShareInsight =
    !posting &&
    !shareInsightLoading &&
    !overLimit &&
    (draft.trim().length >= 8 || Boolean(shareInsightUrl))
  const embedLabels: EmbedUiLabels = {
    showWidget: t("showWidget"),
    hideWidget: t("hideWidget"),
    openSource: t("openSource"),
    unsupportedWidget: t("unsupportedWidget"),
  }
  const slashSymbol = slashQuery.trim().toUpperCase()
  const financeSlashActions: Array<{
    provider: FinanceEmbedProvider
    title: string
    accent: string
  }> = [
    {
      provider: "tradingview",
      title: t("widgetTradingView"),
      accent: "#0ea5e9",
    },
    {
      provider: "coinmarketcap",
      title: t("widgetCoinMarketCap"),
      accent: "#f59e0b",
    },
  ]

  useEffect(() => {
    if (shareInsightVariants.length === 0 || !shareInsightSourceDraft) {
      return
    }

    if (draft !== shareInsightSourceDraft) {
      setShareInsightVariants([])
      setShareInsightSourceDraft("")
    }
  }, [draft, shareInsightSourceDraft, shareInsightVariants.length])

  const handleRequestShareInsight = useCallback(async () => {
    if (!canRequestShareInsight) {
      return
    }

    const sourceDraft = draft
    setShareInsightLoading(true)
    setShareInsightError("")
    setShareInsightVariants([])

    try {
      const response = await fetch(SHARE_INSIGHT_API_PATH, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: sourceDraft,
          url: shareInsightUrl,
          locale,
        }),
      })
      const data = await response.json().catch(() => null) as ShareInsightResponse | { error?: string } | null

      const errorMessage = data && "error" in data && typeof data.error === "string"
        ? data.error
        : t("shareInsightLoadFailed")

      if (!response.ok || !data || !("variants" in data) || data.variants.length === 0) {
        throw new Error(errorMessage)
      }

      setShareInsightSourceDraft(sourceDraft)
      setShareInsightVariants(data.variants)
    } catch (error) {
      console.error("Share insight draft error:", error)
      setShareInsightError(t("shareInsightLoadFailed"))
    } finally {
      setShareInsightLoading(false)
    }
  }, [canRequestShareInsight, draft, locale, shareInsightUrl, t])

  const handleApplyShareInsightVariant = useCallback((variant: ShareInsightVariant) => {
    onDraftChange(variant.text, variant.text.length)
    setShareInsightVariants([])
    setShareInsightSourceDraft("")
    setShareInsightError("")

    requestAnimationFrame(() => {
      if (!composeTextareaRef.current) return
      composeTextareaRef.current.focus()
      composeTextareaRef.current.setSelectionRange(variant.text.length, variant.text.length)
    })
  }, [composeTextareaRef, onDraftChange])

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
          <div
            data-ru-font="display"
            style={{ flex: 1, fontFamily: "var(--font-sans)", fontSize: "17px", fontWeight: 800, letterSpacing: "-0.5px", textAlign: "center" }}
          >
            {community ? t("writeToCommunity") : t("newPost")}
          </div>
        </div>
      </div>
      <div style={{ padding: "20px" }}>
        <div style={{
          display: "flex",
          gap: "12px",
          paddingBottom: "16px",
          borderBottom: "1px solid var(--ui-border)",
        }}
        >
          <UserAvatar
            src={currentUser.avatar_url}
            initials={currentUser.avatar_initials}
            color={currentUser.avatar_color}
            size={44}
            alt={currentUser.display_name}
          />
          <div style={{ flex: 1 }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: "8px", marginBottom: "8px" }}>
              <span style={{ fontSize: "15px", fontWeight: 700 }}>{currentUser.display_name}</span>
              <span style={{ fontSize: "13px", fontFamily: "var(--font-mono)", color: "var(--ui-muted)" }}>@{currentUser.username}</span>
            </div>
            {community && (
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  minHeight: "28px",
                  padding: "0 12px",
                  borderRadius: "999px",
                  background: "var(--ui-surface)",
                  color: "var(--ui-primary)",
                  fontSize: "12px",
                  fontWeight: 700,
                  marginBottom: "10px",
                }}
              >
                {community.name}
              </div>
            )}
            <textarea
              ref={composeTextareaRef}
              placeholder={community ? t("communityComposePlaceholder") : t("whatHappening")}
              value={draft}
              onChange={(event) => onDraftChange(event.target.value, event.target.selectionStart)}
              onClick={(event) => onDraftClick(event.currentTarget.value, event.currentTarget.selectionStart)}
              onKeyDown={onComposeKeyDown}
              autoFocus
              rows={6}
              style={{
                width: "100%",
                background: "transparent",
                border: "none",
                outline: "none",
                fontFamily: "var(--font-sans)",
                fontSize: "16px",
                color: "var(--ui-text)",
                resize: "none",
                lineHeight: 1.6,
                minHeight: "120px",
                boxSizing: "border-box",
              }}
            />
            {(canRequestShareInsight || shareInsightLoading || shareInsightError || shareInsightVariants.length > 0) && (
              <div style={{ marginTop: "10px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={handleRequestShareInsight}
                    disabled={!canRequestShareInsight}
                    style={{
                      minHeight: "34px",
                      border: "1px solid var(--ui-border)",
                      borderRadius: "999px",
                      background: "var(--ui-surface)",
                      color: canRequestShareInsight ? "var(--ui-primary)" : "var(--ui-muted)",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "8px",
                      padding: "0 12px",
                      fontFamily: "var(--font-sans)",
                      fontSize: "13px",
                      fontWeight: 800,
                      cursor: canRequestShareInsight ? "pointer" : "not-allowed",
                      opacity: canRequestShareInsight ? 1 : 0.7,
                    }}
                  >
                    {shareInsightLoading ? (
                      <Loader2Icon size={15} style={{ animation: "industrySpin 1s linear infinite" }} />
                    ) : (
                      <SparklesIcon size={15} />
                    )}
                    {shareInsightLoading ? t("shareInsightDrafting") : t("shareInsightMakeDraft")}
                  </button>
                  {shareInsightVariants.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setShareInsightVariants([])
                        setShareInsightSourceDraft("")
                      }}
                      style={{
                        border: "none",
                        background: "transparent",
                        color: "var(--ui-muted)",
                        fontFamily: "var(--font-sans)",
                        fontSize: "13px",
                        fontWeight: 700,
                        cursor: "pointer",
                        padding: "6px 2px",
                      }}
                    >
                      {t("shareInsightDismiss")}
                    </button>
                  )}
                </div>
                {shareInsightError && (
                  <div style={{ color: "var(--ui-danger)", fontSize: "13px", fontWeight: 700, marginTop: "8px" }}>
                    {shareInsightError}
                  </div>
                )}
                <AnimatePresence initial={false}>
                  {shareInsightVariants.length > 0 && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18, ease: "easeOut" }}
                      style={{
                        display: "grid",
                        gap: "8px",
                        marginTop: "10px",
                      }}
                    >
                      <div style={{ color: "var(--ui-muted)", fontSize: "12px", fontWeight: 800, textTransform: "uppercase" }}>
                        {t("shareInsightSuggestions")}
                      </div>
                      {shareInsightVariants.map((variant) => (
                        <button
                          key={variant.id}
                          type="button"
                          onClick={() => handleApplyShareInsightVariant(variant)}
                          style={{
                            width: "100%",
                            border: "1px solid var(--ui-border)",
                            borderRadius: "12px",
                            background: "var(--ui-panel)",
                            color: "var(--ui-text)",
                            cursor: "pointer",
                            padding: "12px",
                            textAlign: "left",
                            fontFamily: "var(--font-sans)",
                          }}
                        >
                          <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginBottom: "6px" }}>
                            <span style={{ color: "var(--ui-primary)", fontSize: "13px", fontWeight: 800 }}>
                              {variant.title}
                            </span>
                            <span style={{ color: "var(--ui-muted)", fontSize: "12px", fontWeight: 800 }}>
                              {t("shareInsightApply")}
                            </span>
                          </span>
                          <span style={{ display: "block", fontSize: "14px", lineHeight: 1.5, whiteSpace: "pre-wrap" }}>
                            {variant.text}
                          </span>
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
            <AnimatePresence initial={false}>
              {draftTags.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: "easeOut" }}
                  style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "8px" }}
                >
                  {draftTags.map((tag, index) => (
                    <motion.button
                      key={tag}
                      type="button"
                      layout
                      initial={{ opacity: 0, y: -8, scale: 0.9 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.92 }}
                      transition={{
                        duration: 0.2,
                        delay: index * 0.02,
                        ease: [0.22, 1, 0.36, 1],
                        layout: { duration: 0.18 },
                      }}
                      onClick={() => onRemoveDraftTag(tag)}
                      style={{
                        border: "none",
                        padding: "1px",
                        borderRadius: "999px",
                        background: "linear-gradient(135deg, rgba(29,155,240,0.95), rgba(82,188,255,0.55), rgba(29,155,240,0.9))",
                        backgroundSize: "180% 180%",
                        animation: "tagGradientShift 6s ease infinite",
                        cursor: "pointer",
                        boxShadow: "0 10px 28px rgba(29, 155, 240, 0.14)",
                      }}
                      title={tag}
                    >
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "8px",
                          minHeight: "32px",
                          padding: "0 12px",
                          borderRadius: "999px",
                          background: "var(--ui-panel)",
                          color: "var(--ui-primary)",
                          fontFamily: "var(--font-sans)",
                          fontSize: "13px",
                          fontWeight: 700,
                          letterSpacing: "-0.2px",
                          whiteSpace: "nowrap",
                        }}
                      >
                        <span>{tag}</span>
                        <span style={{ fontSize: "14px", color: "var(--ui-muted)" }}>
                          <XIcon size={12} />
                        </span>
                      </span>
                    </motion.button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
            {mediaFiles.length > 0 && (
              <div
                style={{
                  marginTop: "8px",
                  display: "grid",
                  gap: "8px",
                  gridTemplateColumns: mediaFiles.length === 1 ? "1fr" : "repeat(2, minmax(0, 1fr))",
                }}
              >
                {mediaFiles.map((media, index) => (
                  <div
                    key={`${media.previewUrl}-${index}`}
                    style={{
                      position: "relative",
                      borderRadius: "14px",
                      overflow: "hidden",
                      minHeight: mediaFiles.length === 1 ? "220px" : "140px",
                      background: "var(--ui-surface-1)",
                    }}
                  >
                    {media.type === "video" ? (
                      <video
                        src={media.previewUrl}
                        playsInline
                        muted
                        preload="metadata"
                        style={{
                          width: "100%",
                          height: "100%",
                          maxHeight: "260px",
                          objectFit: "cover",
                          display: "block",
                        }}
                      />
                    ) : (
                      <img
                        src={media.previewUrl}
                        alt={t("preview")}
                        style={{ width: "100%", height: "100%", maxHeight: "260px", objectFit: "cover", display: "block" }}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => onRemoveMedia(index)}
                      style={{
                        position: "absolute",
                        top: 8,
                        right: 8,
                        width: 28,
                        height: 28,
                        borderRadius: "50%",
                        background: "var(--ui-overlay-strong)",
                        border: "none",
                        color: "#fff",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <XIcon size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            {mentionRange && mentionUsers.length > 0 && (
              <div
                style={{
                  marginTop: "8px",
                  border: "1px solid var(--ui-border)",
                  borderRadius: "16px",
                  background: "var(--ui-panel)",
                  overflow: "hidden",
                }}
              >
                {mentionUsers.map((user) => (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => onMentionSelect(user)}
                    style={{
                      width: "100%",
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                      padding: "10px 12px",
                      border: "none",
                      background: "transparent",
                      color: "var(--ui-text)",
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <UserAvatar
                      src={user.avatar_url}
                      initials={user.avatar_initials}
                      color={user.avatar_color}
                      size={32}
                      alt={user.display_name}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: "14px", fontWeight: 700 }}>{user.display_name}</div>
                      <div style={{ fontSize: "12px", color: "var(--ui-muted)", fontFamily: "var(--font-mono)" }}>
                        @{user.username}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
            {showSlashMenu && financeSlashActions.length > 0 && (
              <div
                style={{
                  marginTop: "8px",
                  border: "1px solid var(--ui-border)",
                  borderRadius: "14px",
                  background: "var(--ui-panel)",
                  overflow: "hidden",
                  boxShadow: "0 10px 28px var(--ui-shadow)",
                }}
              >
                {financeSlashActions.map((action) => (
                  <button
                    key={action.provider}
                    type="button"
                    onClick={() => onSlashActionSelect(action.provider)}
                    style={{
                      width: "100%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "12px",
                      padding: "10px 12px",
                      border: "none",
                      background: "transparent",
                      color: "var(--ui-text)",
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <span
                      style={{
                        fontSize: "13px",
                        fontWeight: 700,
                        letterSpacing: "-0.15px",
                        color: "var(--ui-text-strong)",
                      }}
                    >
                      {action.title}
                    </span>
                    {slashSymbol && (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          minHeight: "24px",
                          padding: "0 10px",
                          borderRadius: "999px",
                          background: `${action.accent}18`,
                          color: action.accent,
                          fontSize: "11px",
                          fontWeight: 700,
                          letterSpacing: "0.02em",
                          textTransform: "uppercase",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {slashSymbol}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
            {showPollBuilder && (
              <div style={{
                marginTop: "12px",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
                padding: "12px",
                borderRadius: "16px",
                border: "1px solid var(--ui-border)",
                background: "var(--ui-surface-1)",
              }}
              >
                <div style={{ fontSize: "13px", fontWeight: 700 }}>{t("pollOptions")}</div>
                {pollOptions.map((option, index) => (
                  <div key={index} style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                    <input
                      value={option}
                      onChange={(event) => onPollOptionChange(index, event.target.value)}
                      placeholder={`${t("optionLabel")} ${index + 1}`}
                      style={{
                        flex: 1,
                        padding: "11px 12px",
                        borderRadius: "12px",
                        border: "1px solid var(--ui-border-stronger)",
                        background: "var(--ui-surface-2)",
                        color: "var(--ui-text)",
                        fontSize: "14px",
                        fontFamily: "var(--font-sans)",
                        outline: "none",
                        boxSizing: "border-box",
                      }}
                    />
                    {pollOptions.length > 2 && (
                      <button
                        type="button"
                        onClick={() => onRemovePollOption(index)}
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: "10px",
                          border: "none",
                          background: "var(--ui-surface-2)",
                          color: "var(--ui-muted)",
                          cursor: "pointer",
                          fontSize: "18px",
                        }}
                      >
                        <XIcon size={14} />
                      </button>
                    )}
                  </div>
                ))}
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={onAddPollOption}
                    disabled={pollOptions.length >= 4}
                    style={{
                      padding: "8px 12px",
                      borderRadius: "999px",
                      border: "1px solid var(--ui-border-strongest)",
                      background: "transparent",
                      color: "var(--ui-text)",
                      fontFamily: "var(--font-sans)",
                      fontSize: "12px",
                      fontWeight: 700,
                      cursor: pollOptions.length >= 4 ? "default" : "pointer",
                      opacity: pollOptions.length >= 4 ? 0.45 : 1,
                    }}
                  >
                    {t("addOption")}
                  </button>
                  <button
                    type="button"
                    onClick={onTogglePollBuilder}
                    style={{
                      padding: "8px 12px",
                      borderRadius: "999px",
                      border: "1px solid var(--ui-border-strongest)",
                      background: "transparent",
                      color: "var(--ui-muted)",
                      fontFamily: "var(--font-sans)",
                      fontSize: "12px",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {t("removePoll")}
                  </button>
                </div>
              </div>
            )}
            <PostEmbedsBlock content={draft} labels={embedLabels} />
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: "14px" }}>
          <div style={{ display: "flex", gap: "4px" }}>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm,video/quicktime"
              multiple
              onChange={onFileSelect}
              style={{ display: "none" }}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              style={{
                width: 36,
                height: 36,
                borderRadius: "10px",
                border: "none",
                background: "transparent",
                cursor: "pointer",
                color: "var(--ui-primary)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ImageIcon />
            </button>
            <button
              type="button"
              onClick={onTogglePollBuilder}
              style={{
                padding: "0 12px",
                height: 36,
                borderRadius: "999px",
                border: "1px solid var(--ui-border-stronger)",
                background: showPollBuilder ? "var(--ui-surface-2)" : "transparent",
                cursor: "pointer",
                color: "var(--ui-text)",
                fontFamily: "var(--font-sans)",
                fontSize: "12px",
                fontWeight: 700,
              }}
            >
              {showPollBuilder ? t("removePoll") : t("addPoll")}
            </button>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <span style={{
              fontFamily: "var(--font-mono)",
              fontSize: "13px",
              color: incompletePoll
                ? "var(--ui-warning)"
                : nearLimit
                  ? (overLimit ? "var(--ui-error)" : "var(--ui-warning)")
                  : "var(--ui-muted)",
            }}
            >
              {incompletePoll ? `${trimmedPollOptions.length}/2` : remaining}
            </span>
            <button
              onClick={onPost}
              disabled={!canPost}
              style={{
                padding: "9px 22px",
                borderRadius: "100px",
                border: "none",
                cursor: "pointer",
                fontFamily: "var(--font-sans)",
                fontWeight: 700,
                fontSize: "14px",
                background: "var(--ui-primary)",
                color: "#fff",
                opacity: canPost ? 1 : 0.4,
              }}
            >
              {posting ? "..." : t("post")}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}
