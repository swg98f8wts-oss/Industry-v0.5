"use client"

import { useEffect, useId, useMemo, useRef, useState } from "react"

import {
  buildTradingViewWidgetUrl,
  buildTradingViewUrl,
  extractPostEmbeds,
  type FinanceEmbed,
  type LinkEmbed,
  normalizeThreadsEmbedUrl,
  type ParsedPostEmbed,
} from "@/lib/post-embeds"

export type EmbedUiLabels = {
  showWidget: string
  hideWidget: string
  openSource: string
  unsupportedWidget: string
}

const X_WIDGETS_SRC = "https://platform.twitter.com/widgets.js"
const COINMARKETCAP_WIDGET_SRC = "https://files.coinmarketcap.com/static/widget/currency.js"
const THREADS_WIDGET_SRC = "https://www.threads.net/embed.js"
const TIKTOK_WIDGET_SRC = "https://www.tiktok.com/embed.js"
const YOUTUBE_OEMBED_ENDPOINT = "https://www.youtube.com/oembed"

declare global {
  interface Window {
    TradingView?: {
      widget: new (config: Record<string, unknown>) => unknown
    }
    twttr?: {
      widgets?: {
        createTweet: (
          tweetId: string,
          target: HTMLElement,
          options?: Record<string, string | number | boolean>,
        ) => Promise<unknown>
        load?: (target?: HTMLElement | null) => void
      }
    }
  }
}

const externalScriptCache = new Map<string, Promise<void>>()
const youtubeOEmbedCache = new Map<string, Promise<string | null>>()

function stopClick(event: React.MouseEvent<HTMLElement>) {
  event.stopPropagation()
}

function loadScriptOnce(src: string, isReady?: () => boolean) {
  if (isReady?.()) {
    return Promise.resolve()
  }

  const cached = externalScriptCache.get(src)
  if (cached) {
    return cached
  }

  const promise = new Promise<void>((resolve, reject) => {
    if (typeof document === "undefined") {
      resolve()
      return
    }

    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`)
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true })
      existing.addEventListener("error", () => reject(new Error(`Failed to load ${src}`)), { once: true })
      if (isReady?.()) {
        resolve()
      }
      return
    }

    const script = document.createElement("script")
    script.src = src
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error(`Failed to load ${src}`))
    document.body.appendChild(script)
  })

  externalScriptCache.set(src, promise)
  return promise
}

function useEmbedTheme() {
  const [theme, setTheme] = useState<"light" | "dark">("dark")

  useEffect(() => {
    if (typeof document === "undefined") return
    const nextTheme = document.documentElement.dataset.theme === "light" ? "light" : "dark"
    setTheme(nextTheme)
  }, [])

  return theme
}

function loadYouTubeTitle(url: string) {
  const cached = youtubeOEmbedCache.get(url)
  if (cached) {
    return cached
  }

  const request = fetch(
    `${YOUTUBE_OEMBED_ENDPOINT}?url=${encodeURIComponent(url)}&format=json`,
  )
    .then(async (response) => {
      if (!response.ok) {
        return null
      }

      const data = await response.json() as { title?: string }
      return typeof data.title === "string" && data.title.trim().length > 0
        ? data.title.trim()
        : null
    })
    .catch(() => null)

  youtubeOEmbedCache.set(url, request)
  return request
}

function useYouTubeTitle(url: string, fallbackTitle: string) {
  const [title, setTitle] = useState(fallbackTitle)

  useEffect(() => {
    let cancelled = false

    setTitle(fallbackTitle)
    loadYouTubeTitle(url).then((nextTitle) => {
      if (!cancelled && nextTitle) {
        setTitle(nextTitle)
      }
    })

    return () => {
      cancelled = true
    }
  }, [fallbackTitle, url])

  return title
}

function ProviderPill({
  label,
  accent,
}: {
  label: string
  accent: string
}) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        minHeight: "24px",
        padding: "0 10px",
        borderRadius: "999px",
        background: `${accent}18`,
        color: accent,
        fontSize: "12px",
        fontWeight: 700,
        letterSpacing: "-0.1px",
      }}
    >
      {label}
    </span>
  )
}

function ActionButton({
  label,
  onClick,
  subtle = false,
}: {
  label: string
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void
  subtle?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        border: "none",
        borderRadius: "999px",
        minHeight: "34px",
        padding: "0 14px",
        background: subtle ? "var(--ui-surface-2)" : "var(--ui-primary)",
        color: subtle ? "var(--ui-text)" : "#fff",
        fontFamily: "var(--font-sans)",
        fontSize: "12px",
        fontWeight: 700,
        cursor: "pointer",
      }}
    >
      {label}
    </button>
  )
}

function EmbedCardFrame({
  providerLabel,
  accent,
  title,
  subtitle,
  children,
}: {
  providerLabel: string
  accent: string
  title: string
  subtitle: string
  children?: React.ReactNode
}) {
  return (
    <div
      onClick={stopClick}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "12px",
        marginTop: "10px",
        padding: "14px",
        borderRadius: "18px",
        border: "1px solid var(--ui-border-stronger)",
        background: "linear-gradient(180deg, var(--ui-panel), var(--ui-surface-1))",
        boxShadow: "0 12px 30px var(--ui-shadow)",
      }}
    >
      <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: "8px" }}>
        <ProviderPill label={providerLabel} accent={accent} />
        <div style={{ fontSize: "15px", fontWeight: 800, color: "var(--ui-text-strong)", wordBreak: "break-word" }}>
          {title}
        </div>
        <div style={{ fontSize: "13px", color: "var(--ui-muted)", wordBreak: "break-word" }}>
          {subtitle}
        </div>
      </div>
      {children}
    </div>
  )
}

function ExternalLinkActionRow({
  url,
  expanded,
  canExpand,
  labels,
  onToggle,
}: {
  url: string
  expanded: boolean
  canExpand: boolean
  labels: EmbedUiLabels
  onToggle: () => void
}) {
  return (
    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
      {canExpand && (
        <ActionButton
          label={expanded ? labels.hideWidget : labels.showWidget}
          onClick={(event) => {
            event.stopPropagation()
            onToggle()
          }}
        />
      )}
      <ActionButton
        label={labels.openSource}
        subtle
        onClick={(event) => {
          event.stopPropagation()
          window.open(url, "_blank", "noopener,noreferrer")
        }}
      />
    </div>
  )
}

function TradingViewWidget({
  symbol,
}: {
  symbol: string
}) {
  const frameId = `tradingview_${useId().replace(/:/g, "-")}`
  const theme = useEmbedTheme()
  const src = useMemo(
    () => buildTradingViewWidgetUrl(symbol, theme, frameId),
    [frameId, symbol, theme],
  )

  return (
    <iframe
      src={src}
      title={`TradingView ${symbol}`}
      loading="lazy"
      allowFullScreen
      style={{
        width: "100%",
        minHeight: "360px",
        border: "none",
        borderRadius: "16px",
        background: "var(--ui-surface-2)",
      }}
    />
  )
}

function CoinMarketCapWidget({
  embed,
  labels,
}: {
  embed: FinanceEmbed
  labels: EmbedUiLabels
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const host = ref.current
    if (!host || !embed.currencyId) return

    host.innerHTML = ""
    const widget = document.createElement("div")
    widget.className = "coinmarketcap-currency-widget"
    widget.dataset.currencyid = embed.currencyId
    widget.dataset.base = "USD"
    widget.dataset.secondary = ""
    widget.dataset.ticker = "true"
    widget.dataset.rank = "true"
    widget.dataset.marketcap = "true"
    widget.dataset.volume = "true"
    widget.dataset.statsticker = "true"
    widget.dataset.stats = "USD"
    host.appendChild(widget)

    const script = document.createElement("script")
    script.src = COINMARKETCAP_WIDGET_SRC
    script.async = true
    script.type = "text/javascript"
    host.appendChild(script)

    return () => {
      host.innerHTML = ""
    }
  }, [embed.currencyId])

  if (!embed.currencyId) {
    return (
      <div
        style={{
          width: "100%",
          padding: "16px",
          borderRadius: "16px",
          background: "var(--ui-surface-2)",
          color: "var(--ui-muted)",
          fontSize: "13px",
          lineHeight: 1.6,
        }}
      >
        {labels.unsupportedWidget}
      </div>
    )
  }

  return <div ref={ref} style={{ width: "100%", minHeight: "180px", borderRadius: "16px", overflow: "hidden" }} />
}

function XPostWidget({
  tweetId,
  url,
  labels,
}: {
  tweetId: string
  url: string
  labels: EmbedUiLabels
}) {
  const ref = useRef<HTMLDivElement>(null)
  const theme = useEmbedTheme()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    const fallbackTimer = typeof window !== "undefined"
      ? window.setTimeout(() => {
        const target = ref.current
        if (!cancelled && target && !target.querySelector("iframe")) {
          setFailed(true)
        }
      }, 4_000)
      : undefined

    const renderTweet = async () => {
      const target = ref.current
      if (!target) return

      target.innerHTML = ""
      setFailed(false)
      try {
        await loadScriptOnce(X_WIDGETS_SRC, () => Boolean(window.twttr?.widgets))
        if (!cancelled && target && window.twttr?.widgets) {
          await window.twttr.widgets.createTweet(tweetId, target, {
            align: "left",
            conversation: "none",
            theme,
            dnt: true,
          })
        }
      } catch {
        if (!cancelled && target) {
          target.innerHTML = ""
          setFailed(true)
        }
      }
    }

    renderTweet()

    return () => {
      cancelled = true
      if (fallbackTimer) {
        window.clearTimeout(fallbackTimer)
      }
    }
  }, [theme, tweetId])

  if (failed) {
    return (
      <div
        style={{
          width: "100%",
          padding: "16px",
          borderRadius: "16px",
          background: "var(--ui-surface-2)",
          color: "var(--ui-muted)",
          fontSize: "13px",
          lineHeight: 1.6,
        }}
      >
        {labels.unsupportedWidget}
        <div style={{ marginTop: "10px" }}>
          <ActionButton
            label={labels.openSource}
            subtle
            onClick={(event) => {
              event.stopPropagation()
              window.open(url, "_blank", "noopener,noreferrer")
            }}
          />
        </div>
      </div>
    )
  }

  return <div ref={ref} style={{ width: "100%", minHeight: "180px" }} />
}

function ThreadsWidget({
  url,
  labels,
}: {
  url: string
  labels: EmbedUiLabels
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const host = ref.current
    if (!host) return

    const embedUrl = normalizeThreadsEmbedUrl(url)
    const blockquoteId = `ig-tp-${Math.random().toString(36).slice(2, 10)}`

    host.innerHTML = ""
    setFailed(false)

    const blockquote = document.createElement("blockquote")
    blockquote.className = "text-post-media"
    blockquote.setAttribute("data-text-post-permalink", embedUrl)
    blockquote.setAttribute("data-text-post-version", "0")
    blockquote.id = blockquoteId
    blockquote.style.cssText = [
      "background:#FFFFFF",
      "border:1px solid #00000026",
      "border-radius:16px",
      "max-width:658px",
      "min-width:270px",
      "padding:0",
      "width:calc(100% - 2px)",
      "margin:0",
    ].join(";")

    const link = document.createElement("a")
    link.href = embedUrl
    link.target = "_blank"
    link.rel = "noopener noreferrer"
    link.style.cssText = [
      "background:#FFFFFF",
      "line-height:0",
      "padding:0",
      "text-align:center",
      "text-decoration:none",
      "width:100%",
      "font-family:-apple-system,BlinkMacSystemFont,sans-serif",
      "display:block",
      "color:#0f172a",
    ].join(";")
    link.innerHTML = "<div style=\"padding:32px 20px;font-size:15px;line-height:21px;font-weight:600;\">View on Threads</div>"

    blockquote.appendChild(link)
    host.appendChild(blockquote)

    const script = document.createElement("script")
    script.src = THREADS_WIDGET_SRC
    script.async = true
    script.onload = () => {
      window.setTimeout(() => {
        if (!host.querySelector("iframe")) {
          setFailed(true)
        }
      }, 2_500)
    }
    script.onerror = () => setFailed(true)
    host.appendChild(script)

    return () => {
      host.innerHTML = ""
    }
  }, [url])

  if (failed) {
    return (
      <div
        style={{
          width: "100%",
          padding: "16px",
          borderRadius: "16px",
          background: "var(--ui-surface-2)",
          color: "var(--ui-muted)",
          fontSize: "13px",
          lineHeight: 1.6,
        }}
      >
        {labels.unsupportedWidget}
      </div>
    )
  }

  return <div ref={ref} style={{ width: "100%", minHeight: "168px", borderRadius: "16px", overflow: "hidden" }} />
}

function FinanceEmbedCard({
  embed,
  labels,
}: {
  embed: FinanceEmbed
  labels: EmbedUiLabels
}) {
  const [expanded, setExpanded] = useState(false)
  const accent = embed.provider === "tradingview" ? "#0ea5e9" : "#f59e0b"
  const providerLabel = embed.provider === "tradingview" ? "TradingView" : "CoinMarketCap"

  return (
    <EmbedCardFrame
      providerLabel={providerLabel}
      accent={accent}
      title={embed.label}
      subtitle={embed.symbol}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "12px", width: "100%" }}>
        <ExternalLinkActionRow
          url={embed.url}
          expanded={expanded}
          canExpand
          labels={labels}
          onToggle={() => setExpanded((value) => !value)}
        />
        {expanded && (
          embed.provider === "tradingview"
            ? <TradingViewWidget symbol={embed.symbol} />
            : <CoinMarketCapWidget embed={embed} labels={labels} />
        )}
      </div>
    </EmbedCardFrame>
  )
}

function YouTubeEmbedCard({
  embed,
  labels,
}: {
  embed: LinkEmbed
  labels: EmbedUiLabels
}) {
  const [expanded, setExpanded] = useState(false)
  const title = useYouTubeTitle(embed.url, "YouTube video")

  return (
    <EmbedCardFrame
      providerLabel="YouTube"
      accent="#ff4d4f"
      title={title}
      subtitle={embed.videoId || embed.url}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "12px", width: "100%" }}>
        {embed.thumbnailUrl && !expanded && (
          <img
            src={embed.thumbnailUrl}
            alt=""
            onClick={(event) => {
              event.stopPropagation()
              setExpanded(true)
            }}
            style={{
              width: "100%",
              maxHeight: "260px",
              objectFit: "cover",
              borderRadius: "16px",
              display: "block",
              cursor: "pointer",
            }}
          />
        )}
        <ExternalLinkActionRow
          url={embed.url}
          expanded={expanded}
          canExpand={Boolean(embed.videoId)}
          labels={labels}
          onToggle={() => setExpanded((value) => !value)}
        />
        {expanded && embed.videoId && (
          <div style={{ position: "relative", paddingTop: "56.25%", borderRadius: "16px", overflow: "hidden" }}>
            <iframe
              src={`https://www.youtube.com/embed/${embed.videoId}?rel=0&modestbranding=1&playsinline=1`}
              title="YouTube"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                border: "none",
              }}
            />
          </div>
        )}
      </div>
    </EmbedCardFrame>
  )
}

function ResponsiveVideoFrame({
  src,
  title,
  ratio = "16 / 9",
  maxWidth,
}: {
  src: string
  title: string
  ratio?: string
  maxWidth?: string
}) {
  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        maxWidth,
        margin: maxWidth ? "0 auto" : undefined,
        aspectRatio: ratio,
        borderRadius: "16px",
        overflow: "hidden",
        background: "var(--ui-surface-2)",
      }}
    >
      <iframe
        src={src}
        title={title}
        loading="lazy"
        allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; fullscreen"
        sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          border: "none",
        }}
      />
    </div>
  )
}

function VideoIframeEmbedCard({
  embed,
  labels,
  providerLabel,
  accent,
  title,
  ratio = "16 / 9",
  maxWidth,
}: {
  embed: LinkEmbed
  labels: EmbedUiLabels
  providerLabel: string
  accent: string
  title: string
  ratio?: string
  maxWidth?: string
}) {
  const [expanded, setExpanded] = useState(false)

  return (
    <EmbedCardFrame
      providerLabel={providerLabel}
      accent={accent}
      title={title}
      subtitle={embed.subtitle || embed.url}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "12px", width: "100%" }}>
        <ExternalLinkActionRow
          url={embed.url}
          expanded={expanded}
          canExpand={Boolean(embed.embedUrl)}
          labels={labels}
          onToggle={() => setExpanded((value) => !value)}
        />
        {expanded && embed.embedUrl && (
          <ResponsiveVideoFrame
            src={embed.embedUrl}
            title={title}
            ratio={ratio}
            maxWidth={maxWidth}
          />
        )}
      </div>
    </EmbedCardFrame>
  )
}

function TikTokWidget({
  embed,
  labels,
}: {
  embed: LinkEmbed
  labels: EmbedUiLabels
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const host = ref.current
    if (!host || !embed.videoId) return

    host.innerHTML = ""
    setFailed(false)

    const blockquote = document.createElement("blockquote")
    blockquote.className = "tiktok-embed"
    blockquote.setAttribute("cite", embed.url)
    blockquote.setAttribute("data-video-id", embed.videoId)
    blockquote.style.cssText = [
      "max-width:605px",
      "min-width:325px",
      "margin:0 auto",
    ].join(";")

    const section = document.createElement("section")
    blockquote.appendChild(section)
    host.appendChild(blockquote)

    const script = document.createElement("script")
    script.src = TIKTOK_WIDGET_SRC
    script.async = true
    script.onload = () => {
      window.setTimeout(() => {
        if (!host.querySelector("iframe")) {
          setFailed(true)
        }
      }, 2_500)
    }
    script.onerror = () => setFailed(true)
    host.appendChild(script)

    return () => {
      host.innerHTML = ""
    }
  }, [embed.url, embed.videoId])

  if (failed) {
    return (
      <div
        style={{
          width: "100%",
          padding: "16px",
          borderRadius: "16px",
          background: "var(--ui-surface-2)",
          color: "var(--ui-muted)",
          fontSize: "13px",
          lineHeight: 1.6,
        }}
      >
        {labels.unsupportedWidget}
      </div>
    )
  }

  return <div ref={ref} style={{ width: "100%", minHeight: "360px", borderRadius: "16px", overflow: "hidden" }} />
}

function TikTokEmbedCard({
  embed,
  labels,
}: {
  embed: LinkEmbed
  labels: EmbedUiLabels
}) {
  const [expanded, setExpanded] = useState(false)

  return (
    <EmbedCardFrame
      providerLabel="TikTok"
      accent="#22d3ee"
      title="TikTok video"
      subtitle={embed.subtitle || embed.url}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "12px", width: "100%" }}>
        <ExternalLinkActionRow
          url={embed.url}
          expanded={expanded}
          canExpand={Boolean(embed.videoId)}
          labels={labels}
          onToggle={() => setExpanded((value) => !value)}
        />
        {expanded && <TikTokWidget embed={embed} labels={labels} />}
      </div>
    </EmbedCardFrame>
  )
}

function XEmbedCard({
  embed,
  labels,
}: {
  embed: LinkEmbed
  labels: EmbedUiLabels
}) {
  const [expanded, setExpanded] = useState(false)

  return (
    <EmbedCardFrame
      providerLabel="X"
      accent="#94a3b8"
      title={embed.subtitle || "X post"}
      subtitle={embed.url}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "12px", width: "100%" }}>
        <ExternalLinkActionRow
          url={embed.url}
          expanded={expanded}
          canExpand={Boolean(embed.tweetId)}
          labels={labels}
          onToggle={() => setExpanded((value) => !value)}
        />
        {expanded && embed.tweetId && <XPostWidget tweetId={embed.tweetId} url={embed.url} labels={labels} />}
      </div>
    </EmbedCardFrame>
  )
}

function ThreadsEmbedCard({
  embed,
  labels,
}: {
  embed: LinkEmbed
  labels: EmbedUiLabels
}) {
  const [expanded, setExpanded] = useState(false)

  return (
    <EmbedCardFrame
      providerLabel="Threads"
      accent="#a855f7"
      title={embed.subtitle || "Threads post"}
      subtitle={embed.url}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "12px", width: "100%" }}>
        <ExternalLinkActionRow
          url={embed.url}
          expanded={expanded}
          canExpand
          labels={labels}
          onToggle={() => setExpanded((value) => !value)}
        />
        {expanded && <ThreadsWidget url={embed.url} labels={labels} />}
      </div>
    </EmbedCardFrame>
  )
}

function GenericEmbedCard({
  embed,
  labels,
}: {
  embed: LinkEmbed
  labels: EmbedUiLabels
}) {
  const providerLabel = embed.provider === "generic"
    ? embed.host
    : embed.provider.charAt(0).toUpperCase() + embed.provider.slice(1)

  return (
    <EmbedCardFrame
      providerLabel={providerLabel}
      accent="#64748b"
      title={embed.title}
      subtitle={embed.subtitle}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "12px", width: "100%" }}>
        <ExternalLinkActionRow
          url={embed.url}
          expanded={false}
          canExpand={false}
          labels={labels}
          onToggle={() => {}}
        />
      </div>
    </EmbedCardFrame>
  )
}

function SingleEmbedCard({
  embed,
  labels,
}: {
  embed: ParsedPostEmbed
  labels: EmbedUiLabels
}) {
  if (embed.kind === "finance") {
    return <FinanceEmbedCard embed={embed} labels={labels} />
  }

  if (embed.provider === "youtube") {
    return <YouTubeEmbedCard embed={embed} labels={labels} />
  }

  if (embed.provider === "x") {
    return <XEmbedCard embed={embed} labels={labels} />
  }

  if (embed.provider === "threads") {
    return <ThreadsEmbedCard embed={embed} labels={labels} />
  }

  if (embed.provider === "rutube") {
    return (
      <VideoIframeEmbedCard
        embed={embed}
        labels={labels}
        providerLabel="Rutube"
        accent="#22c55e"
        title="Rutube video"
      />
    )
  }

  if (embed.provider === "vk") {
    return (
      <VideoIframeEmbedCard
        embed={embed}
        labels={labels}
        providerLabel="VK Video"
        accent="#3b82f6"
        title="VK Video"
      />
    )
  }

  if (embed.provider === "tiktok") {
    return <TikTokEmbedCard embed={embed} labels={labels} />
  }

  return <GenericEmbedCard embed={embed} labels={labels} />
}

export function PostEmbedsBlock({
  content,
  labels,
}: {
  content: string
  labels: EmbedUiLabels
}) {
  const embeds = useMemo(() => extractPostEmbeds(content).embeds, [content])

  if (embeds.length === 0) {
    return null
  }

  return (
    <>
      {embeds.map((embed) => (
        <SingleEmbedCard key={embed.id} embed={embed} labels={labels} />
      ))}
    </>
  )
}

export function getFallbackEmbedUrl(embed: ParsedPostEmbed) {
  if (embed.kind === "finance" && embed.provider === "tradingview") {
    return buildTradingViewUrl(embed.symbol)
  }

  return embed.url
}
