export type FinanceEmbedProvider = "tradingview" | "coinmarketcap"

export type LinkEmbedProvider =
  | "youtube"
  | "x"
  | "threads"
  | "rutube"
  | "tiktok"
  | "vk"
  | "tradingview"
  | "coinmarketcap"
  | "generic"

export type FinanceEmbed = {
  id: string
  kind: "finance"
  provider: FinanceEmbedProvider
  symbol: string
  label: string
  url: string
  currencyId?: string
  slug?: string
}

export type LinkEmbed = {
  id: string
  kind: "link"
  provider: LinkEmbedProvider
  url: string
  host: string
  title: string
  subtitle: string
  thumbnailUrl?: string
  videoId?: string
  tweetId?: string
  username?: string
  embedUrl?: string
}

export type ParsedPostEmbed = FinanceEmbed | LinkEmbed

type CoinMarketCapAsset = {
  currencyId: string
  slug: string
  label: string
}

type TradingViewShortcut = {
  symbol: string
  label: string
}

const EMBED_TOKEN_REGEX = /\[\[embed\|(tradingview|coinmarketcap)\|([^\]|]+?)(?:\|([^\]]+))?\]\]/gi
const URL_REGEX = /https?:\/\/[^\s]+/gi

const CMC_ASSET_MAP: Record<string, CoinMarketCapAsset> = {
  BTC: { currencyId: "1", slug: "bitcoin", label: "Bitcoin" },
  ETH: { currencyId: "1027", slug: "ethereum", label: "Ethereum" },
  USDT: { currencyId: "825", slug: "tether", label: "Tether" },
  XRP: { currencyId: "52", slug: "xrp", label: "XRP" },
  BNB: { currencyId: "1839", slug: "bnb", label: "BNB" },
  SOL: { currencyId: "5426", slug: "solana", label: "Solana" },
  USDC: { currencyId: "3408", slug: "usd-coin", label: "USD Coin" },
  DOGE: { currencyId: "74", slug: "dogecoin", label: "Dogecoin" },
  ADA: { currencyId: "2010", slug: "cardano", label: "Cardano" },
  TRX: { currencyId: "1958", slug: "tron", label: "TRON" },
  TON: { currencyId: "11419", slug: "toncoin", label: "Toncoin" },
  LINK: { currencyId: "1975", slug: "chainlink", label: "Chainlink" },
  AVAX: { currencyId: "5805", slug: "avalanche", label: "Avalanche" },
  SHIB: { currencyId: "5994", slug: "shiba-inu", label: "Shiba Inu" },
  LTC: { currencyId: "2", slug: "litecoin", label: "Litecoin" },
  DOT: { currencyId: "6636", slug: "polkadot-new", label: "Polkadot" },
  ATOM: { currencyId: "3794", slug: "cosmos", label: "Cosmos" },
  NEAR: { currencyId: "6535", slug: "near-protocol", label: "NEAR Protocol" },
  SUI: { currencyId: "20947", slug: "sui", label: "Sui" },
}

const TRADINGVIEW_CRYPTO_SYMBOL_MAP: Record<string, string> = {
  BTC: "BINANCE:BTCUSDT",
  ETH: "BINANCE:ETHUSDT",
  SOL: "BINANCE:SOLUSDT",
  BNB: "BINANCE:BNBUSDT",
  XRP: "BINANCE:XRPUSDT",
  ADA: "BINANCE:ADAUSDT",
  DOGE: "BINANCE:DOGEUSDT",
  TON: "BINANCE:TONUSDT",
  LINK: "BINANCE:LINKUSDT",
  AVAX: "BINANCE:AVAXUSDT",
  LTC: "BINANCE:LTCUSDT",
  DOT: "BINANCE:DOTUSDT",
  ATOM: "BINANCE:ATOMUSDT",
  NEAR: "BINANCE:NEARUSDT",
  SUI: "BINANCE:SUIUSDT",
  TRX: "BINANCE:TRXUSDT",
}

const TRADINGVIEW_EQUITY_SYMBOL_MAP: Record<string, string> = {
  AAPL: "NASDAQ:AAPL",
  MSFT: "NASDAQ:MSFT",
  NVDA: "NASDAQ:NVDA",
  AMZN: "NASDAQ:AMZN",
  GOOGL: "NASDAQ:GOOGL",
  GOOG: "NASDAQ:GOOG",
  META: "NASDAQ:META",
  TSLA: "NASDAQ:TSLA",
  AMD: "NASDAQ:AMD",
  NFLX: "NASDAQ:NFLX",
  COIN: "NASDAQ:COIN",
  MSTR: "NASDAQ:MSTR",
  PLTR: "NASDAQ:PLTR",
  SPY: "AMEX:SPY",
  QQQ: "NASDAQ:QQQ",
  DIA: "AMEX:DIA",
  IWM: "AMEX:IWM",
}

function sanitizeEmbedTokenPart(value: string) {
  return value
    .replace(/\[/g, "")
    .replace(/\]/g, "")
    .replace(/\|/g, " ")
    .trim()
}

function normalizeHost(hostname: string) {
  return hostname.replace(/^www\./i, "").toLowerCase()
}

function isHostOrSubdomain(host: string, domain: string) {
  return host === domain || host.endsWith(`.${domain}`)
}

function trimUrlToken(value: string) {
  return value.replace(/[),.!?;:]+$/g, "")
}

export function normalizeThreadsEmbedUrl(rawUrl: string) {
  try {
    const url = new URL(rawUrl)
    const host = normalizeHost(url.hostname)

    if (!host.endsWith("threads.net") && !host.endsWith("threads.com")) {
      return rawUrl
    }

    url.hostname = "www.threads.net"
    return url.toString()
  } catch {
    return rawUrl
  }
}

function titleFromUrl(url: URL) {
  const segments = url.pathname.split("/").filter(Boolean)
  const candidate = segments.at(-1) || normalizeHost(url.hostname)

  return decodeURIComponent(candidate)
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function resolveCoinMarketCapAsset(symbolOrSlug: string, label?: string | null) {
  const raw = sanitizeEmbedTokenPart(symbolOrSlug)
  const upper = raw.toUpperCase()
  const mapped = CMC_ASSET_MAP[upper]

  if (mapped) {
    return {
      symbol: upper,
      label: sanitizeEmbedTokenPart(label || mapped.label),
      currencyId: mapped.currencyId,
      slug: mapped.slug,
      url: `https://coinmarketcap.com/currencies/${mapped.slug}/`,
    }
  }

  const slug = raw.toLowerCase().replace(/\s+/g, "-")
  return {
    symbol: upper,
    label: sanitizeEmbedTokenPart(label || raw || "CoinMarketCap asset"),
    currencyId: undefined,
    slug,
    url: `https://coinmarketcap.com/currencies/${slug}/`,
  }
}

export function resolveTradingViewShortcut(symbolOrSlug: string, label?: string | null): TradingViewShortcut {
  const raw = sanitizeEmbedTokenPart(symbolOrSlug).toUpperCase()
  const resolvedLabel = sanitizeEmbedTokenPart(label || raw)

  if (!raw) {
    return {
      symbol: "",
      label: resolvedLabel,
    }
  }

  if (raw.includes(":")) {
    return {
      symbol: raw,
      label: resolvedLabel || raw.split(":").at(-1)?.replace(/USDT?$/i, "") || raw,
    }
  }

  const cryptoMatch = TRADINGVIEW_CRYPTO_SYMBOL_MAP[raw]
  if (cryptoMatch) {
    return {
      symbol: cryptoMatch,
      label: resolvedLabel || raw,
    }
  }

  const equityMatch = TRADINGVIEW_EQUITY_SYMBOL_MAP[raw]
  if (equityMatch) {
    return {
      symbol: equityMatch,
      label: resolvedLabel || raw,
    }
  }

  return {
    symbol: raw,
    label: resolvedLabel || raw,
  }
}

export function formatTradingViewWidgetSymbol(symbol: string) {
  const normalized = sanitizeEmbedTokenPart(symbol).toUpperCase()
  if (!normalized) {
    return ""
  }

  return normalized.includes("|") ? normalized : `${normalized}|1D`
}

export function buildTradingViewUrl(symbol: string) {
  const normalized = resolveTradingViewShortcut(symbol).symbol
  if (!normalized) {
    return "https://www.tradingview.com/"
  }

  if (normalized.includes(":")) {
    return `https://www.tradingview.com/symbols/${encodeURIComponent(normalized.replace(":", "-"))}/`
  }

  return `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(normalized)}`
}

export function buildTradingViewWidgetUrl(
  symbol: string,
  theme: "light" | "dark",
  frameElementId: string,
) {
  const url = new URL("https://s.tradingview.com/widgetembed/")

  url.searchParams.set("hideideas", "1")
  url.searchParams.set("overrides", "{}")
  url.searchParams.set("enabled_features", "[]")
  url.searchParams.set("disabled_features", "[]")
  url.searchParams.set("locale", "en")

  const payload = {
    symbol,
    frameElementId,
    interval: "D",
    hide_side_toolbar: "1",
    allow_symbol_change: "0",
    save_image: "0",
    studies: "[]",
    theme,
    style: "3",
    timezone: "Etc/UTC",
    withdateranges: "1",
    studies_overrides: "{}",
    utm_medium: "widget",
    utm_campaign: "chart",
    utm_term: symbol,
    "page-uri": "__NHTTP__",
  }

  return `${url.toString()}#${encodeURIComponent(JSON.stringify(payload))}`
}

export function buildFinanceEmbedToken(
  provider: FinanceEmbedProvider,
  symbol: string,
  label?: string,
) {
  const normalizedSymbol = sanitizeEmbedTokenPart(symbol).toUpperCase()
  const normalizedLabel = sanitizeEmbedTokenPart(label || "")

  if (!normalizedSymbol) {
    return ""
  }

  return normalizedLabel.length > 0
    ? `[[embed|${provider}|${normalizedSymbol}|${normalizedLabel}]]`
    : `[[embed|${provider}|${normalizedSymbol}]]`
}

export function buildFinanceShortcutToken(
  provider: FinanceEmbedProvider,
  query: string,
) {
  const normalizedQuery = sanitizeEmbedTokenPart(query).toUpperCase()

  if (!normalizedQuery) {
    return ""
  }

  if (provider === "tradingview") {
    const resolved = resolveTradingViewShortcut(normalizedQuery)
    return buildFinanceEmbedToken(provider, resolved.symbol, resolved.label)
  }

  return buildFinanceEmbedToken(provider, normalizedQuery)
}

function parseFinanceEmbedToken(match: RegExpMatchArray, index: number): FinanceEmbed | null {
  const provider = match[1] as FinanceEmbedProvider
  const rawSymbol = sanitizeEmbedTokenPart(match[2] || "")
  const rawLabel = sanitizeEmbedTokenPart(match[3] || "")

  if (!rawSymbol) {
    return null
  }

  if (provider === "coinmarketcap") {
    const resolved = resolveCoinMarketCapAsset(rawSymbol, rawLabel)
    return {
      id: `finance-${provider}-${resolved.symbol}-${index}`,
      kind: "finance",
      provider,
      symbol: resolved.symbol,
      label: resolved.label,
      url: resolved.url,
      currencyId: resolved.currencyId,
      slug: resolved.slug,
    }
  }

  const resolved = resolveTradingViewShortcut(rawSymbol, rawLabel)

  return {
    id: `finance-${provider}-${resolved.symbol || rawSymbol}-${index}`,
    kind: "finance",
    provider,
    symbol: resolved.symbol,
    label: resolved.label,
    url: buildTradingViewUrl(resolved.symbol),
  }
}

function parseYouTubeVideoId(url: URL) {
  const host = normalizeHost(url.hostname)

  if (host === "youtu.be") {
    return url.pathname.split("/").filter(Boolean)[0] || null
  }

  if (host.endsWith("youtube.com")) {
    if (url.pathname === "/watch") {
      return url.searchParams.get("v")
    }

    if (url.pathname.startsWith("/shorts/")) {
      return url.pathname.split("/")[2] || null
    }

    if (url.pathname.startsWith("/embed/")) {
      return url.pathname.split("/")[2] || null
    }
  }

  return null
}

function parseRutubeVideo(url: URL) {
  const pathMatch = url.pathname.match(/^\/video\/(private\/)?([a-z0-9]+)\/?$/i)
  if (pathMatch) {
    const accessKey = url.searchParams.get("p")
    const videoId = pathMatch[2]
    const embedUrl = accessKey
      ? `https://rutube.ru/play/embed/${videoId}/?p=${encodeURIComponent(accessKey)}`
      : `https://rutube.ru/play/embed/${videoId}`

    return {
      videoId,
      embedUrl,
    }
  }

  const embedMatch = url.pathname.match(/^\/play\/embed\/([a-z0-9]+)\/?$/i)
  if (embedMatch) {
    return {
      videoId: embedMatch[1],
      embedUrl: url.toString(),
    }
  }

  return null
}

function parseTikTokVideo(url: URL) {
  const pathMatch = url.pathname.match(/^\/@([^/]+)\/video\/(\d+)/)
  if (!pathMatch) {
    return null
  }

  return {
    username: pathMatch[1],
    videoId: pathMatch[2],
    embedUrl: `https://www.tiktok.com/embed/v2/${pathMatch[2]}`,
  }
}

function parseVkVideo(url: URL) {
  if (url.pathname === "/video_ext.php") {
    const oid = url.searchParams.get("oid")
    const id = url.searchParams.get("id")

    if (!oid || !id) {
      return null
    }

    const embedUrl = new URL("https://vk.com/video_ext.php")
    embedUrl.searchParams.set("oid", oid)
    embedUrl.searchParams.set("id", id)
    embedUrl.searchParams.set("hd", url.searchParams.get("hd") || "2")
    embedUrl.searchParams.set("autoplay", "0")

    const hash = url.searchParams.get("hash")
    if (hash) {
      embedUrl.searchParams.set("hash", hash)
    }

    return {
      videoId: `${oid}_${id}`,
      embedUrl: embedUrl.toString(),
    }
  }

  const pathMatch = url.pathname.match(/^\/video(-?\d+)_([0-9]+)/)
  if (!pathMatch) {
    return null
  }

  const oid = pathMatch[1]
  const id = pathMatch[2]
  const embedUrl = new URL("https://vk.com/video_ext.php")
  embedUrl.searchParams.set("oid", oid)
  embedUrl.searchParams.set("id", id)
  embedUrl.searchParams.set("hd", "2")
  embedUrl.searchParams.set("autoplay", "0")

  return {
    videoId: `${oid}_${id}`,
    embedUrl: embedUrl.toString(),
  }
}

function parseExternalUrl(rawUrl: string, index: number): LinkEmbed | null {
  try {
    const parsedUrl = new URL(rawUrl)
    const host = normalizeHost(parsedUrl.hostname)

    if (host === "youtu.be" || isHostOrSubdomain(host, "youtube.com")) {
      const videoId = parseYouTubeVideoId(parsedUrl)
      if (!videoId) return null

      return {
        id: `link-youtube-${videoId}-${index}`,
        kind: "link",
        provider: "youtube",
        url: parsedUrl.toString(),
        host,
        title: "YouTube",
        subtitle: videoId,
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        videoId,
      }
    }

    if (host === "x.com" || host === "twitter.com") {
      const pathMatch = parsedUrl.pathname.match(/^\/([^/]+)\/status\/(\d+)/)
      if (!pathMatch) return null

      return {
        id: `link-x-${pathMatch[2]}-${index}`,
        kind: "link",
        provider: "x",
        url: parsedUrl.toString(),
        host,
        title: "X",
        subtitle: `@${pathMatch[1]}`,
        tweetId: pathMatch[2],
        username: pathMatch[1],
      }
    }

    if (isHostOrSubdomain(host, "threads.net") || isHostOrSubdomain(host, "threads.com")) {
      const usernameMatch = parsedUrl.pathname.match(/^\/@([^/]+)\/post\/([^/?#]+)/)

      return {
        id: `link-threads-${index}`,
        kind: "link",
        provider: "threads",
        url: parsedUrl.toString(),
        host,
        title: "Threads",
        subtitle: usernameMatch ? `@${usernameMatch[1]}` : titleFromUrl(parsedUrl) || host,
        username: usernameMatch?.[1],
      }
    }

    if (isHostOrSubdomain(host, "rutube.ru")) {
      const rutubeVideo = parseRutubeVideo(parsedUrl)

      return {
        id: `link-rutube-${index}`,
        kind: "link",
        provider: "rutube",
        url: parsedUrl.toString(),
        host,
        title: "Rutube video",
        subtitle: rutubeVideo?.videoId || titleFromUrl(parsedUrl) || host,
        videoId: rutubeVideo?.videoId,
        embedUrl: rutubeVideo?.embedUrl,
      }
    }

    if (isHostOrSubdomain(host, "tiktok.com")) {
      const tikTokVideo = parseTikTokVideo(parsedUrl)

      return {
        id: `link-tiktok-${index}`,
        kind: "link",
        provider: "tiktok",
        url: parsedUrl.toString(),
        host,
        title: "TikTok video",
        subtitle: tikTokVideo?.username ? `@${tikTokVideo.username}` : titleFromUrl(parsedUrl) || host,
        videoId: tikTokVideo?.videoId,
        username: tikTokVideo?.username,
        embedUrl: tikTokVideo?.embedUrl,
      }
    }

    if (host.endsWith("vk.com") || host.endsWith("vkvideo.ru")) {
      const vkVideo = parseVkVideo(parsedUrl)

      return {
        id: `link-vk-${index}`,
        kind: "link",
        provider: "vk",
        url: parsedUrl.toString(),
        host,
        title: "VK Video",
        subtitle: vkVideo?.videoId || titleFromUrl(parsedUrl) || host,
        videoId: vkVideo?.videoId,
        embedUrl: vkVideo?.embedUrl,
      }
    }

    if (host.endsWith("tradingview.com")) {
      return {
        id: `link-tradingview-${index}`,
        kind: "link",
        provider: "tradingview",
        url: parsedUrl.toString(),
        host,
        title: "TradingView",
        subtitle: titleFromUrl(parsedUrl) || host,
      }
    }

    if (host.endsWith("coinmarketcap.com")) {
      return {
        id: `link-cmc-${index}`,
        kind: "link",
        provider: "coinmarketcap",
        url: parsedUrl.toString(),
        host,
        title: "CoinMarketCap",
        subtitle: titleFromUrl(parsedUrl) || host,
      }
    }

    return {
      id: `link-generic-${host}-${index}`,
      kind: "link",
      provider: "generic",
      url: parsedUrl.toString(),
      host,
      title: host,
      subtitle: parsedUrl.pathname === "/" ? parsedUrl.toString() : titleFromUrl(parsedUrl) || parsedUrl.toString(),
    }
  } catch {
    return null
  }
}

function isFinanceTokenLine(value: string) {
  return /^\[\[embed\|(tradingview|coinmarketcap)\|([^\]|]+?)(?:\|([^\]]+))?\]\]$/i.test(value)
}

export function extractPostEmbeds(rawContent: string) {
  const embeds: ParsedPostEmbed[] = []

  for (const match of rawContent.matchAll(EMBED_TOKEN_REGEX)) {
    const parsed = parseFinanceEmbedToken(match, match.index ?? embeds.length)
    if (parsed) {
      embeds.push(parsed)
    }
  }

  const seenUrls = new Set<string>()
  for (const match of rawContent.matchAll(URL_REGEX)) {
    const normalizedUrl = trimUrlToken(match[0])
    if (!normalizedUrl || seenUrls.has(normalizedUrl)) {
      continue
    }

    const parsed = parseExternalUrl(normalizedUrl, match.index ?? embeds.length)
    if (parsed) {
      embeds.push(parsed)
      seenUrls.add(normalizedUrl)
    }
  }

  const standaloneUrls = new Set<string>()
  for (const line of rawContent.split("\n")) {
    const trimmed = line.trim()
    if (!trimmed) continue

    const normalizedUrl = trimUrlToken(trimmed)
    if (parseExternalUrl(normalizedUrl, 0)) {
      standaloneUrls.add(normalizedUrl)
    }
  }

  const visibleContent = rawContent
    .split("\n")
    .map((line) => {
      const trimmed = line.trim()
      if (!trimmed) return ""
      if (isFinanceTokenLine(trimmed)) return ""
      if (standaloneUrls.has(trimUrlToken(trimmed))) return ""
      return line.replace(EMBED_TOKEN_REGEX, "").trimEnd()
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()

  return {
    content: visibleContent,
    embeds,
  }
}

export function summarizePostEmbed(embed: ParsedPostEmbed) {
  if (embed.kind === "finance") {
    return `${embed.provider === "tradingview" ? "TradingView" : "CoinMarketCap"} · ${embed.label}`
  }

  switch (embed.provider) {
    case "youtube":
      return "YouTube video"
    case "x":
      return embed.username ? `X post by @${embed.username}` : "X post"
    case "threads":
      return "Threads post"
    case "rutube":
      return "Rutube link"
    case "tiktok":
      return "TikTok link"
    case "vk":
      return "VK link"
    case "tradingview":
      return "TradingView link"
    case "coinmarketcap":
      return "CoinMarketCap link"
    default:
      return embed.host
  }
}
