"use client"

import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  CircleHelpIcon,
  ExternalLinkIcon,
  Loader2Icon,
  MinusCircleIcon,
  ShieldCheckIcon,
  XCircleIcon,
} from "lucide-react"
import { XIcon } from "@/components/icons"
import type { FactCheckResponse, FactCheckSource, FactCheckVerdict } from "@/lib/ai/fact-check"

export type FactCheckLabels = {
  title: string
  checking: string
  close: string
  sources: string
  noSources: string
  disclaimer: string
  loadFailed: string
  retry: string
  verdictSupported: string
  verdictLikely: string
  verdictMixed: string
  verdictUnsupported: string
  verdictInsufficient: string
  confidenceLow: string
  confidenceMedium: string
  confidenceHigh: string
  limitations: string
  checkedAt: string
}

function verdictMeta(verdict: FactCheckVerdict, labels: FactCheckLabels) {
  switch (verdict) {
    case "supported":
      return {
        label: labels.verdictSupported,
        color: "var(--ui-success)",
        background: "color-mix(in srgb, var(--ui-success) 14%, transparent)",
        icon: <CheckCircle2Icon size={16} />,
      }
    case "likely":
      return {
        label: labels.verdictLikely,
        color: "var(--ui-primary)",
        background: "var(--ui-primary-tint)",
        icon: <ShieldCheckIcon size={16} />,
      }
    case "mixed":
      return {
        label: labels.verdictMixed,
        color: "var(--ui-warning)",
        background: "color-mix(in srgb, var(--ui-warning) 14%, transparent)",
        icon: <MinusCircleIcon size={16} />,
      }
    case "unsupported":
      return {
        label: labels.verdictUnsupported,
        color: "var(--ui-danger)",
        background: "color-mix(in srgb, var(--ui-danger) 14%, transparent)",
        icon: <XCircleIcon size={16} />,
      }
    default:
      return {
        label: labels.verdictInsufficient,
        color: "var(--ui-muted-strong)",
        background: "var(--ui-surface)",
        icon: <CircleHelpIcon size={16} />,
      }
  }
}

function confidenceLabel(confidence: FactCheckResponse["confidence"], labels: FactCheckLabels) {
  switch (confidence) {
    case "high":
      return labels.confidenceHigh
    case "medium":
      return labels.confidenceMedium
    default:
      return labels.confidenceLow
  }
}

function formatCheckedAt(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }

  return date.toLocaleString([], {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export default function FactCheckModal({
  postPreview,
  result,
  loading,
  error,
  labels,
  onClose,
  onRetry,
}: {
  postPreview: string
  result: FactCheckResponse | null
  loading: boolean
  error: string | null
  labels: FactCheckLabels
  onClose: () => void
  onRetry: () => void
}) {
  const meta = verdictMeta(result?.verdict ?? "insufficient_context", labels)
  const sourceById = new Map((result?.sources ?? []).map((source) => [source.id, source]))

  return (
    <div
      data-ru-font="text"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 640,
        background: "var(--ui-overlay)",
        backdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "flex-end",
        fontFamily: "var(--font-sans)",
      }}
      onClick={onClose}
    >
      <div
        data-ru-font="text"
        style={{
          width: "100%",
          maxWidth: "620px",
          maxHeight: "90vh",
          margin: "0 auto",
          background: "var(--ui-panel)",
          border: "1px solid var(--ui-border-strong)",
          borderBottom: "none",
          borderRadius: "24px 24px 0 0",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          animation: "slideUp 0.25s cubic-bezier(0.34,1.2,0.64,1)",
          boxShadow: "0 22px 70px var(--ui-shadow)",
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            padding: "16px 18px",
            borderBottom: "1px solid var(--ui-border)",
          }}
        >
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: "999px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "var(--ui-primary-tint)",
              color: "var(--ui-primary)",
              flexShrink: 0,
            }}
          >
            <ShieldCheckIcon size={17} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: "16px", fontWeight: 800, letterSpacing: "-0.03em" }}>
              {labels.title}
            </div>
            <div style={{ marginTop: "2px", color: "var(--ui-muted)", fontSize: "12px", lineHeight: 1.4 }}>
              {labels.disclaimer}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={labels.close}
            title={labels.close}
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
              flexShrink: 0,
            }}
          >
            <XIcon size={16} />
          </button>
        </div>

        <div style={{ overflowY: "auto", padding: "16px 18px 22px" }}>
          <div
            style={{
              padding: "12px 14px",
              borderRadius: "14px",
              border: "1px solid var(--ui-border)",
              background: "var(--ui-surface)",
              color: "var(--ui-text-strong)",
              fontSize: "13px",
              lineHeight: 1.55,
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              marginBottom: "14px",
            }}
          >
            {postPreview}
          </div>

          {loading && (
            <div
              style={{
                minHeight: "180px",
                display: "grid",
                placeItems: "center",
                color: "var(--ui-muted)",
                gap: "10px",
              }}
            >
              <Loader2Icon size={24} style={{ animation: "industrySpin 1s linear infinite" }} />
              <div style={{ fontSize: "14px", fontWeight: 700 }}>{labels.checking}</div>
            </div>
          )}

          {!loading && error && (
            <div
              style={{
                border: "1px solid color-mix(in srgb, var(--ui-danger) 40%, var(--ui-border))",
                background: "color-mix(in srgb, var(--ui-danger) 10%, var(--ui-panel))",
                borderRadius: "14px",
                padding: "14px",
                color: "var(--ui-text)",
              }}
            >
              <div style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
                <AlertTriangleIcon size={18} color="var(--ui-danger)" />
                <div style={{ flex: 1, fontSize: "13px", lineHeight: 1.5 }}>{error}</div>
              </div>
              <button
                type="button"
                onClick={onRetry}
                style={{
                  marginTop: "12px",
                  border: "none",
                  borderRadius: "999px",
                  background: "var(--ui-primary)",
                  color: "#fff",
                  padding: "9px 14px",
                  fontFamily: "var(--font-sans)",
                  fontSize: "13px",
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                {labels.retry}
              </button>
            </div>
          )}

          {!loading && !error && result && (
            <>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  flexWrap: "wrap",
                  marginBottom: "12px",
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "7px",
                    minHeight: 32,
                    padding: "0 11px",
                    borderRadius: "999px",
                    background: meta.background,
                    color: meta.color,
                    fontSize: "12px",
                    fontWeight: 800,
                  }}
                >
                  {meta.icon}
                  {meta.label}
                </span>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    minHeight: 32,
                    padding: "0 11px",
                    borderRadius: "999px",
                    background: "var(--ui-surface)",
                    color: "var(--ui-muted-strong)",
                    fontFamily: "var(--font-mono)",
                    fontSize: "11px",
                    fontWeight: 700,
                  }}
                >
                  {confidenceLabel(result.confidence, labels)}
                </span>
                <span
                  style={{
                    color: "var(--ui-muted)",
                    fontFamily: "var(--font-mono)",
                    fontSize: "11px",
                  }}
                >
                  {labels.checkedAt}: {formatCheckedAt(result.checkedAt)}
                </span>
              </div>

              <div style={{ fontSize: "14px", lineHeight: 1.65, color: "var(--ui-text-strong)", marginBottom: "16px" }}>
                {result.summary}
              </div>

              {result.claims.length > 0 && (
                <div style={{ display: "grid", gap: "10px", marginBottom: "16px" }}>
                  {result.claims.map((claim) => {
                    const claimMeta = verdictMeta(claim.assessment, labels)
                    const claimSources = claim.sourceIds
                      .map((sourceId) => sourceById.get(sourceId))
                      .filter((source): source is FactCheckSource => Boolean(source))

                    return (
                      <div
                        key={claim.id}
                        style={{
                          border: "1px solid var(--ui-border)",
                          borderRadius: "14px",
                          padding: "12px",
                          background: "var(--ui-panel)",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "7px", marginBottom: "8px" }}>
                          <span style={{ color: claimMeta.color, display: "inline-flex" }}>
                            {claimMeta.icon}
                          </span>
                          <span style={{ color: claimMeta.color, fontSize: "12px", fontWeight: 800 }}>
                            {claimMeta.label}
                          </span>
                        </div>
                        <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--ui-text)", lineHeight: 1.45, marginBottom: "6px" }}>
                          {claim.text}
                        </div>
                        <div style={{ fontSize: "13px", lineHeight: 1.55, color: "var(--ui-muted-strong)" }}>
                          {claim.explanation}
                        </div>
                        {claimSources.length > 0 && (
                          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "10px" }}>
                            {claimSources.map((source) => (
                              <a
                                key={source.id}
                                href={source.url}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(event) => event.stopPropagation()}
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "5px",
                                  maxWidth: "100%",
                                  borderRadius: "999px",
                                  background: "var(--ui-surface)",
                                  color: "var(--ui-primary)",
                                  padding: "6px 9px",
                                  fontSize: "11px",
                                  fontWeight: 800,
                                  textDecoration: "none",
                                }}
                              >
                                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                  {source.title}
                                </span>
                                <ExternalLinkIcon size={12} />
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}

              <div style={{ marginBottom: "16px" }}>
                <div style={{ fontSize: "12px", fontWeight: 900, textTransform: "uppercase", color: "var(--ui-muted)", marginBottom: "8px" }}>
                  {labels.sources}
                </div>
                {result.sources.length === 0 ? (
                  <div style={{ color: "var(--ui-muted-2)", fontSize: "13px", lineHeight: 1.5 }}>
                    {labels.noSources}
                  </div>
                ) : (
                  <div style={{ display: "grid", gap: "8px" }}>
                    {result.sources.map((source) => (
                      <a
                        key={source.id}
                        href={source.url}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(event) => event.stopPropagation()}
                        style={{
                          display: "grid",
                          gridTemplateColumns: "minmax(0, 1fr) auto",
                          alignItems: "center",
                          gap: "10px",
                          border: "1px solid var(--ui-border)",
                          borderRadius: "12px",
                          background: "var(--ui-surface)",
                          padding: "10px 12px",
                          color: "var(--ui-text)",
                          textDecoration: "none",
                        }}
                      >
                        <span style={{ minWidth: 0 }}>
                          <span style={{ display: "block", fontSize: "13px", fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {source.title}
                          </span>
                          <span style={{ display: "block", marginTop: "2px", color: "var(--ui-muted)", fontSize: "11px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {source.url}
                          </span>
                        </span>
                        <ExternalLinkIcon size={15} color="var(--ui-primary)" />
                      </a>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div style={{ fontSize: "12px", fontWeight: 900, textTransform: "uppercase", color: "var(--ui-muted)", marginBottom: "8px" }}>
                  {labels.limitations}
                </div>
                <div style={{ display: "grid", gap: "7px" }}>
                  {result.limitations.map((limitation) => (
                    <div key={limitation} style={{ display: "flex", gap: "8px", color: "var(--ui-muted-strong)", fontSize: "12px", lineHeight: 1.5 }}>
                      <span style={{ color: "var(--ui-muted-2)" }}>-</span>
                      <span>{limitation}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
