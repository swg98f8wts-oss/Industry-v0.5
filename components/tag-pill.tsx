"use client"

export default function TagPill({
  tag,
  onClick,
  compact = false,
}: {
  tag: string
  onClick?: () => void
  compact?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        border: "none",
        padding: "1px",
        borderRadius: "999px",
        background: "linear-gradient(135deg, rgba(29,155,240,0.95), rgba(82,188,255,0.55), rgba(29,155,240,0.9))",
        backgroundSize: "180% 180%",
        animation: "tagGradientShift 6s ease infinite",
        cursor: onClick ? "pointer" : "default",
        boxShadow: "0 10px 28px rgba(29, 155, 240, 0.14)",
      }}
    >
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          minHeight: compact ? "30px" : "32px",
          padding: compact ? "0 12px" : "0 13px",
          borderRadius: "999px",
          background: "var(--ui-panel)",
          color: "var(--ui-primary)",
          fontFamily: "var(--font-sans)",
          fontSize: compact ? "12px" : "13px",
          fontWeight: 700,
          letterSpacing: "-0.2px",
          whiteSpace: "nowrap",
        }}
      >
        {tag}
      </span>
    </button>
  )
}
