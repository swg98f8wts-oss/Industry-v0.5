"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { ChangeEvent, KeyboardEvent } from "react"

import type { User } from "@/lib/types"
import { consumeCompletedHashtags } from "@/lib/tags"

export type ComposeMediaDraft = {
  file: File
  previewUrl: string
  type: "image" | "video"
}

function resolveComposeMediaType(file: File): ComposeMediaDraft["type"] | null {
  if (file.type.startsWith("image/")) {
    return "image"
  }

  if (file.type.startsWith("video/") || file.type === "video/quicktime") {
    return "video"
  }

  return null
}

export function useCompose() {
  const [draft, setDraft] = useState("")
  const [draftTags, setDraftTags] = useState<string[]>([])
  const [mediaFiles, setMediaFiles] = useState<ComposeMediaDraft[]>([])
  const [showPollBuilder, setShowPollBuilder] = useState(false)
  const [pollOptions, setPollOptions] = useState(["", ""])
  const [mentionQuery, setMentionQuery] = useState("")
  const [mentionRange, setMentionRange] = useState<{ start: number; end: number } | null>(null)
  const [pendingPollVotes, setPendingPollVotes] = useState<Record<string, boolean>>({})
  const [posting, setPosting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const composeTextareaRef = useRef<HTMLTextAreaElement>(null)
  const mediaFilesRef = useRef<ComposeMediaDraft[]>([])

  useEffect(() => {
    mediaFilesRef.current = mediaFiles
  }, [mediaFiles])

  useEffect(() => () => {
    mediaFilesRef.current.forEach((item) => {
      URL.revokeObjectURL(item.previewUrl)
    })
  }, [])

  const syncMentionState = useCallback((value: string, caretPosition?: number | null) => {
    const caret = typeof caretPosition === "number" ? caretPosition : value.length
    const prefix = value.slice(0, caret)
    const atIndex = prefix.lastIndexOf("@")

    if (atIndex === -1) {
      setMentionQuery("")
      setMentionRange(null)
      return
    }

    const before = prefix.slice(0, atIndex)
    const rawQuery = prefix.slice(atIndex + 1)
    const isBoundary = atIndex === 0 || /\s/.test(before.slice(-1))
    const isValid = isBoundary && !/\s/.test(rawQuery)

    if (!isValid) {
      setMentionQuery("")
      setMentionRange(null)
      return
    }

    setMentionQuery(rawQuery.toLowerCase())
    setMentionRange({ start: atIndex, end: caret })
  }, [])

  const handleDraftChange = useCallback((value: string, caretPosition?: number | null) => {
    const consumed = consumeCompletedHashtags(value)
    const nextDraft = consumed.text

    if (consumed.tags.length > 0) {
      setDraftTags((current) => Array.from(new Set([...current, ...consumed.tags])).slice(0, 12))
    }

    setDraft(nextDraft)
    syncMentionState(
      nextDraft,
      typeof caretPosition === "number" ? Math.min(caretPosition, nextDraft.length) : caretPosition,
    )

    if (nextDraft !== value) {
      requestAnimationFrame(() => {
        if (!composeTextareaRef.current) return
        const nextCaret = typeof caretPosition === "number" ? Math.min(caretPosition, nextDraft.length) : nextDraft.length
        composeTextareaRef.current.setSelectionRange(nextCaret, nextCaret)
      })
    }
  }, [syncMentionState])

  const handleRemoveDraftTag = useCallback((tag: string) => {
    setDraftTags((current) => current.filter((item) => item !== tag))
  }, [])

  const handleMentionSelect = useCallback((user: User) => {
    if (!mentionRange) return

    const nextDraft = `${draft.slice(0, mentionRange.start)}@${user.username} ${draft.slice(mentionRange.end)}`
    const nextCaret = mentionRange.start + user.username.length + 2
    setDraft(nextDraft)
    setMentionQuery("")
    setMentionRange(null)

    requestAnimationFrame(() => {
      if (!composeTextareaRef.current) return
      composeTextareaRef.current.focus()
      composeTextareaRef.current.setSelectionRange(nextCaret, nextCaret)
    })
  }, [draft, mentionRange])

  const handleComposeKeyDown = useCallback((
    event: KeyboardEvent<HTMLTextAreaElement>,
    mentionUsers: User[],
  ) => {
    if (event.key !== "Enter" || !mentionUsers.length || !mentionRange) return
    event.preventDefault()
    handleMentionSelect(mentionUsers[0])
  }, [handleMentionSelect, mentionRange])

  const handleFileSelect = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || [])
    event.target.value = ""

    if (files.length === 0) return

    setMediaFiles((current) => {
      const next = [...current]

      for (const file of files) {
        if (next.length >= 4) break
        const type = resolveComposeMediaType(file)
        if (!type) continue

        next.push({
          file,
          type,
          previewUrl: URL.createObjectURL(file),
        })
      }

      return next
    })
  }, [])

  const handleRemoveMedia = useCallback((index: number) => {
    setMediaFiles((current) => {
      const target = current[index]
      if (target) {
        URL.revokeObjectURL(target.previewUrl)
      }

      return current.filter((_, currentIndex) => currentIndex !== index)
    })
  }, [])

  const handlePollOptionChange = useCallback((index: number, value: string) => {
    setPollOptions((options) => options.map((option, currentIndex) => (
      currentIndex === index ? value : option
    )))
  }, [])

  const handleAddPollOption = useCallback(() => {
    setPollOptions((options) => options.length >= 4 ? options : [...options, ""])
  }, [])

  const handleRemovePollOption = useCallback((index: number) => {
    setPollOptions((options) => {
      if (options.length <= 2) return options
      return options.filter((_, currentIndex) => currentIndex !== index)
    })
  }, [])

  const handleTogglePollBuilder = useCallback(() => {
    setShowPollBuilder((current) => {
      if (current) {
        setPollOptions(["", ""])
        return false
      }

      setPollOptions((options) => options.length >= 2 ? options : ["", ""])
      return true
    })
  }, [])

  const resetCompose = useCallback(() => {
    mediaFilesRef.current.forEach((item) => {
      URL.revokeObjectURL(item.previewUrl)
    })
    setDraft("")
    setDraftTags([])
    setMediaFiles([])
    setShowPollBuilder(false)
    setPollOptions(["", ""])
    setMentionQuery("")
    setMentionRange(null)
    setPosting(false)
  }, [])

  return {
    draft,
    setDraft,
    draftTags,
    setDraftTags,
    mediaFiles,
    setMediaFiles,
    showPollBuilder,
    setShowPollBuilder,
    pollOptions,
    setPollOptions,
    mentionQuery,
    setMentionQuery,
    mentionRange,
    setMentionRange,
    pendingPollVotes,
    setPendingPollVotes,
    posting,
    setPosting,
    fileInputRef,
    composeTextareaRef,
    syncMentionState,
    handleDraftChange,
    handleRemoveDraftTag,
    handleMentionSelect,
    handleComposeKeyDown,
    handleFileSelect,
    handleRemoveMedia,
    handlePollOptionChange,
    handleAddPollOption,
    handleRemovePollOption,
    handleTogglePollBuilder,
    resetCompose,
  }
}
