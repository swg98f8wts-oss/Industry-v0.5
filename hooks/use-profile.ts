"use client"

import { useCallback, useState } from "react"

import type { ProfileTab } from "@/components/app/types"

export function useProfile() {
  const [viewingProfile, setViewingProfile] = useState<string | null>(null)
  const [viewingProfileUsername, setViewingProfileUsername] = useState<string | null>(null)
  const [editingProfile, setEditingProfile] = useState(false)
  const [profileTab, setProfileTab] = useState<ProfileTab>("posts")

  const clearViewingProfile = useCallback(() => {
    setViewingProfile(null)
    setViewingProfileUsername(null)
  }, [])

  return {
    viewingProfile,
    setViewingProfile,
    viewingProfileUsername,
    setViewingProfileUsername,
    editingProfile,
    setEditingProfile,
    profileTab,
    setProfileTab,
    clearViewingProfile,
  }
}
