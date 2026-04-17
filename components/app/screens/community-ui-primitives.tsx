import type { CSSProperties } from "react"

type AdaptiveCommunityLabelProps = {
  label: string
  maxFontSize?: number
  minFontSize?: number
  targetLength?: number
  allowWrap?: boolean
  style?: CSSProperties
}

export function adaptiveLabelTextStyle(
  label: string,
  {
    maxFontSize = 13,
    minFontSize = 11,
    targetLength = 12,
    allowWrap = false,
  }: {
    maxFontSize?: number
    minFontSize?: number
    targetLength?: number
    allowWrap?: boolean
  } = {},
): CSSProperties {
  const textLength = Array.from(label.trim()).length
  const overflow = Math.max(0, textLength - targetLength)
  const resolvedFontSize = Math.max(minFontSize, maxFontSize - overflow * 0.42)

  return {
    display: "block",
    maxWidth: "100%",
    fontSize: `${resolvedFontSize}px`,
    lineHeight: allowWrap && textLength > targetLength + 4 ? 1.08 : 1.02,
    letterSpacing: textLength > targetLength ? "-0.02em" : "-0.01em",
    textAlign: "center",
    whiteSpace: allowWrap ? "normal" : "nowrap",
    overflowWrap: allowWrap ? "anywhere" : "normal",
    overflow: "hidden",
    textOverflow: "clip",
  }
}

export function AdaptiveCommunityLabel({
  label,
  maxFontSize = 13,
  minFontSize = 11,
  targetLength = 12,
  allowWrap = false,
  style,
}: AdaptiveCommunityLabelProps) {
  return (
    <span
      style={{
        ...adaptiveLabelTextStyle(label, {
          maxFontSize,
          minFontSize,
          targetLength,
          allowWrap,
        }),
        ...style,
      }}
    >
      {label}
    </span>
  )
}
