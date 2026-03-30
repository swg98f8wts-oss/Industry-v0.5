"use client"

export type AppPage =
  | "home"
  | "search"
  | "compose"
  | "likes"
  | "profile"
  | "notifications"
  | "settings"

export type SettingsTab = "appearance" | "notifications" | "privacy" | "account"

export type SearchFilter = "posts" | "tags" | "accounts"

export type ProfileTab = "posts" | "bookmarks"

export type NotificationMode = "off" | "enabled" | "all" | "selected"
