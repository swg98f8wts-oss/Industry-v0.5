import React, { memo } from "react"
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ImageStyle,
  type PressableProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native"
import Svg, { Circle, Line, Path, Polyline, Rect } from "react-native-svg"
import { LinearGradient } from "expo-linear-gradient"

import industryTokens from "./industry-design-tokens.json"
import {
  INDUSTRY_BUTTON_VARIANTS,
  INDUSTRY_COMPONENT_SPECS,
  INDUSTRY_ICON_SET,
  INDUSTRY_LOGO_LOCKUPS,
  type IndustrySvgNode,
} from "./industry-expo-reuse-pack"

export const industryThemes = {
  dark: industryTokens.themes.dark,
  light: industryTokens.themes.light,
} as const

export type IndustryThemeName = keyof typeof industryThemes
export type IndustryTheme = (typeof industryThemes)[IndustryThemeName]
export type IndustryIconName = keyof typeof INDUSTRY_ICON_SET
export type IndustryLogoVariant = keyof typeof INDUSTRY_LOGO_LOCKUPS
export type IndustryButtonVariant = "primary" | "ghost" | "danger" | "google"

export function getIndustryTheme(name: IndustryThemeName = "dark") {
  return industryThemes[name]
}

function resolveThemeColor(
  theme: IndustryTheme,
  value?: string,
): string | undefined {
  if (!value) return value
  if (value in theme) {
    return theme[value as keyof IndustryTheme]
  }
  return value
}

function renderSvgNode(
  node: IndustrySvgNode,
  index: number,
  color: string,
  fill: string,
  strokeWidth?: number,
  strokeLinecap?: "round",
  strokeLinejoin?: "round",
  fillMode?: "none" | "toggle-currentColor" | "currentColor",
) {
  const shared = {
    key: `${node.type}-${index}`,
    fill:
      node.props.fill ??
      (fillMode === "currentColor" ? color : fill),
    stroke: node.props.stroke ?? color,
    strokeWidth,
    strokeLinecap,
    strokeLinejoin,
  }

  switch (node.type) {
    case "path":
      return <Path {...shared} d={node.props.d} />
    case "circle":
      return <Circle {...shared} cx={node.props.cx} cy={node.props.cy} r={node.props.r} />
    case "line":
      return <Line {...shared} x1={node.props.x1} y1={node.props.y1} x2={node.props.x2} y2={node.props.y2} />
    case "polyline":
      return <Polyline {...shared} points={node.props.points} />
    case "rect":
      return (
        <Rect
          {...shared}
          x={node.props.x}
          y={node.props.y}
          width={node.props.width}
          height={node.props.height}
          rx={node.props.rx}
          ry={node.props.ry}
        />
      )
    default:
      return null
  }
}

export const IndustryIcon = memo(function IndustryIcon({
  name,
  size,
  color,
  filled = false,
  active = false,
}: {
  name: IndustryIconName
  size?: number
  color?: string
  filled?: boolean
  active?: boolean
}) {
  const icon = INDUSTRY_ICON_SET[name]
  const currentColor = color ?? industryThemes.dark.uiText
  const shouldFill = icon.fillMode === "toggle-currentColor" && (filled || active)
  const fill = shouldFill ? currentColor : "none"
  const strokeWidth = active && icon.activeStrokeWidth ? icon.activeStrokeWidth : icon.strokeWidth

  return (
    <Svg
      width={size ?? icon.defaultSize}
      height={size ?? icon.defaultSize}
      viewBox={icon.viewBox}
    >
      {icon.nodes.map((node, index) =>
        renderSvgNode(
          node,
          index,
          currentColor,
          fill,
          strokeWidth,
          icon.strokeLinecap,
          icon.strokeLinejoin,
          icon.fillMode,
        ),
      )}
    </Svg>
  )
})

export function IndustryLogo({
  variant = "homeHeader",
  themeName = "dark",
  slashColor,
  textColor,
  style,
}: {
  variant?: IndustryLogoVariant
  themeName?: IndustryThemeName
  slashColor?: string
  textColor?: string
  style?: StyleProp<ViewStyle>
}) {
  const theme = getIndustryTheme(themeName)
  const lockup = INDUSTRY_LOGO_LOCKUPS[variant]
  const slashStyle = lockup.slash
  const wordStyle = lockup.word

  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: lockup.alignItems as ViewStyle["alignItems"],
          justifyContent: "justifyContent" in lockup ? lockup.justifyContent as ViewStyle["justifyContent"] : undefined,
          gap: lockup.gap,
          paddingLeft: "paddingLeft" in lockup ? lockup.paddingLeft : 0,
          height: "containerHeight" in lockup ? lockup.containerHeight : undefined,
          marginBottom: "marginBottom" in lockup ? lockup.marginBottom : undefined,
        },
        style,
      ]}
    >
      <Text
        style={{
          color: slashColor ?? resolveThemeColor(theme, slashStyle.colorToken),
          fontFamily: slashStyle.fontFamily,
          fontSize: slashStyle.fontSize,
          fontWeight: slashStyle.fontWeight as TextStyle["fontWeight"],
          letterSpacing: slashStyle.letterSpacing,
          lineHeight: slashStyle.lineHeight,
          top: "offsetY" in slashStyle ? slashStyle.offsetY : 0,
        }}
      >
        {slashStyle.text}
      </Text>
      <Text
        style={{
          color: textColor ?? resolveThemeColor(theme, wordStyle.colorToken),
          fontFamily: wordStyle.fontFamily,
          fontSize: wordStyle.fontSize,
          fontWeight: wordStyle.fontWeight as TextStyle["fontWeight"],
          letterSpacing: wordStyle.letterSpacing,
          lineHeight: "lineHeight" in wordStyle ? wordStyle.lineHeight : undefined,
        }}
      >
        {wordStyle.text}
      </Text>
    </View>
  )
}

export function IndustrySplashLogo({
  themeName = "dark",
}: {
  themeName?: IndustryThemeName
}) {
  const theme = getIndustryTheme(themeName)
  const splash = INDUSTRY_LOGO_LOCKUPS.splash

  return (
    <View style={styles.splashFrame}>
      <View
        style={[
          styles.splashGlow,
          {
            width: splash.glowSize,
            height: splash.glowSize,
            borderRadius: splash.glowSize / 2,
            backgroundColor: resolveThemeColor(theme, "uiPrimaryTint"),
          },
        ]}
      />
      <IndustryLogo variant="splash" themeName={themeName} style={styles.splashLogo} />
    </View>
  )
}

export function IndustryButton({
  children,
  variant = "primary",
  themeName = "dark",
  fullWidth = false,
  leftIcon,
  style,
  textStyle,
  ...props
}: PressableProps & {
  children: React.ReactNode
  variant?: IndustryButtonVariant
  themeName?: IndustryThemeName
  fullWidth?: boolean
  leftIcon?: React.ReactNode
  style?: StyleProp<ViewStyle>
  textStyle?: StyleProp<TextStyle>
}) {
  const theme = getIndustryTheme(themeName)
  const variantSpec =
    variant === "primary"
      ? INDUSTRY_BUTTON_VARIANTS.profilePrimaryPill
      : variant === "ghost"
        ? INDUSTRY_BUTTON_VARIANTS.profileGhostPill
        : variant === "danger"
          ? INDUSTRY_BUTTON_VARIANTS.profileDangerPill
          : INDUSTRY_BUTTON_VARIANTS.googleAuthButton

  const content = (
    <View style={[styles.buttonContent, fullWidth && styles.fullWidth]}>
      {leftIcon ? <View style={styles.buttonIcon}>{leftIcon}</View> : null}
      <Text
        style={[
          styles.buttonText,
          {
            color:
              "textColor" in variantSpec && variantSpec.textColor
                ? variantSpec.textColor
                : resolveThemeColor(theme, variantSpec.textColorToken),
            fontFamily: variantSpec.fontFamily,
            fontSize: variantSpec.fontSize,
            fontWeight: variantSpec.fontWeight as TextStyle["fontWeight"],
            letterSpacing: variantSpec.letterSpacing ?? 0,
          },
          textStyle,
        ]}
      >
        {children}
      </Text>
    </View>
  )

  return (
    <Pressable
      {...props}
      style={({ pressed }) => [
        {
          minHeight: variantSpec.minHeight,
          borderRadius: variantSpec.borderRadius,
          width: fullWidth ? "100%" : undefined,
          overflow: "hidden",
          justifyContent: "center",
          opacity: pressed ? 0.92 : 1,
          transform: [{ scale: pressed ? 0.985 : 1 }],
        },
        variant !== "primary" && {
          backgroundColor:
            "backgroundColor" in variantSpec && variantSpec.backgroundColor
              ? variantSpec.backgroundColor
              : resolveThemeColor(theme, variantSpec.backgroundColorToken),
          borderWidth: variantSpec.borderWidth ?? 0,
          borderColor:
            "borderColor" in variantSpec && variantSpec.borderColor
              ? variantSpec.borderColor
              : resolveThemeColor(theme, variantSpec.borderColorToken),
        },
        style,
      ]}
    >
      {variant === "primary" ? (
        <LinearGradient
          colors={variantSpec.backgroundGradient as unknown as readonly [string, string]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[
            styles.buttonInner,
            {
              paddingVertical: variantSpec.paddingVertical,
              paddingHorizontal: variantSpec.paddingHorizontal,
            },
          ]}
        >
          {content}
        </LinearGradient>
      ) : (
        <View
          style={[
            styles.buttonInner,
            {
              paddingVertical: variantSpec.paddingVertical,
              paddingHorizontal: variantSpec.paddingHorizontal,
            },
          ]}
        >
          {content}
        </View>
      )}
    </Pressable>
  )
}

export function IndustryIconButton({
  icon,
  themeName = "dark",
  style,
  ...props
}: PressableProps & {
  icon: React.ReactNode
  themeName?: IndustryThemeName
  style?: StyleProp<ViewStyle>
}) {
  const theme = getIndustryTheme(themeName)
  const spec = INDUSTRY_BUTTON_VARIANTS.iconCircleButton

  return (
    <Pressable
      {...props}
      style={({ pressed }) => [
        {
          width: spec.width,
          height: spec.height,
          borderRadius: spec.borderRadius,
          alignItems: "center",
          justifyContent: "center",
          borderWidth: spec.borderWidth,
          borderColor: resolveThemeColor(theme, spec.borderColorToken),
          backgroundColor: resolveThemeColor(theme, spec.backgroundColorToken),
          opacity: pressed ? 0.9 : 1,
          transform: [{ scale: pressed ? 0.985 : 1 }],
        },
        style,
      ]}
    >
      {icon}
    </Pressable>
  )
}

export function IndustryGoogleButton({
  label,
  themeName = "dark",
  ...props
}: Omit<React.ComponentProps<typeof IndustryButton>, "children" | "variant" | "leftIcon"> & {
  label: string
  themeName?: IndustryThemeName
}) {
  return (
    <IndustryButton
      {...props}
      themeName={themeName}
      variant="google"
      leftIcon={<IndustryIcon name="googleMark" />}
    >
      {label}
    </IndustryButton>
  )
}

export function IndustryAvatar({
  size = INDUSTRY_COMPONENT_SPECS.userAvatar.sizes.post,
  src,
  initials,
  color,
  style,
}: {
  size?: number
  src?: string | null
  initials: string
  color: string
  style?: StyleProp<ImageStyle | ViewStyle>
}) {
  if (src) {
    return (
      <Image
        source={{ uri: src }}
        style={[
          {
            width: size,
            height: size,
            borderRadius: size / 2,
          },
          style,
        ]}
      />
    )
  }

  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: color,
        },
        style as StyleProp<ViewStyle>,
      ]}
    >
      <Text
        style={{
          color: INDUSTRY_COMPONENT_SPECS.userAvatar.initialsTextColor,
          fontSize: Math.max(10, Math.round(size * 0.3)),
          fontWeight: INDUSTRY_COMPONENT_SPECS.userAvatar.initialsFontWeight as TextStyle["fontWeight"],
        }}
      >
        {initials}
      </Text>
    </View>
  )
}

export function IndustryTagPill({
  label,
  themeName = "dark",
}: {
  label: string
  themeName?: IndustryThemeName
}) {
  const theme = getIndustryTheme(themeName)
  const spec = INDUSTRY_COMPONENT_SPECS.tagPill

  return (
    <LinearGradient
      colors={spec.outerGradient as unknown as readonly [string, string, string]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{
        padding: spec.outerPadding,
        borderRadius: spec.outerRadius,
      }}
    >
      <View
        style={{
          minHeight: spec.innerMinHeight,
          paddingHorizontal: spec.innerPaddingHorizontal,
          borderRadius: spec.innerRadius,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: resolveThemeColor(theme, spec.innerBackgroundToken),
        }}
      >
        <Text
          style={{
            color: resolveThemeColor(theme, spec.innerTextToken),
            fontFamily: spec.innerFontFamily,
            fontSize: spec.innerFontSize,
            fontWeight: spec.innerFontWeight as TextStyle["fontWeight"],
            letterSpacing: -0.2,
          }}
        >
          {label}
        </Text>
      </View>
    </LinearGradient>
  )
}

const styles = StyleSheet.create({
  splashFrame: {
    minHeight: 320,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  splashGlow: {
    position: "absolute",
    opacity: 1,
  },
  splashLogo: {
    zIndex: 1,
  },
  buttonInner: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  buttonContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  buttonIcon: {
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: {
    textAlign: "center",
  },
  fullWidth: {
    width: "100%",
  },
})
