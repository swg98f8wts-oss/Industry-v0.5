"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { RefObject, UIEvent } from "react"
import useSWR from "swr"
import useSWRInfinite from "swr/infinite"

import type { AppPage } from "@/components/app/types"
import {
  buildForYouFeedKey,
  dedupePostsById,
  fetcher,
  FOLLOWING_FEED_KEY,
  type PostsResponse,
} from "@/components/app/shared"
import type { Post } from "@/lib/types"

const FOR_YOU_SESSION_REFRESH_MS = 45_000

type UseFeedResult = {
  activeTab: "for-you" | "following"
  setActiveTab: (tab: "for-you" | "following") => void
  homeHeaderHidden: boolean
  homeHeaderHeight: number
  homeHeaderRef: RefObject<HTMLDivElement | null>
  feedScrollRef: RefObject<HTMLDivElement | null>
  handleFeedScroll: (event: UIEvent<HTMLDivElement>) => void
  forYouFeedPages: PostsResponse[]
  forYouSize: number
  setForYouSize: (size: number | ((_size: number) => number)) => Promise<PostsResponse[] | undefined>
  mutateForYouFeed: (
    data?:
      | PostsResponse[]
      | Promise<PostsResponse[] | undefined>
      | ((current: PostsResponse[] | undefined) => PostsResponse[] | undefined),
    shouldRevalidate?: boolean,
  ) => Promise<PostsResponse[] | undefined>
  followingData?: PostsResponse
  feedPosts: Post[]
  isFeedLoading: boolean
  hasForYouMore: boolean
  isForYouLoadingMore: boolean
  isForYouValidating: boolean
  refreshActiveFeed: () => Promise<void>
}

export function useFeed({
  authed,
  page,
}: {
  authed: boolean | null
  page: AppPage
}): UseFeedResult {
  const [activeTab, setActiveTab] = useState<"for-you" | "following">("for-you")
  const [forYouSessionKey, setForYouSessionKey] = useState(0)
  const [homeHeaderHidden, setHomeHeaderHidden] = useState(false)
  const [homeHeaderHeight, setHomeHeaderHeight] = useState(0)
  const homeHeaderRef = useRef<HTMLDivElement>(null)
  const feedScrollRef = useRef<HTMLDivElement>(null)
  const lastScrollTopRef = useRef(0)
  const lastForYouSessionRefreshRef = useRef(0)
  const pendingRefreshResolversRef = useRef<Array<() => void>>([])
  const pendingRefreshTimeoutRef = useRef<number | null>(null)
  const pendingForYouRefreshRef = useRef<{
    awaitingValidation: boolean
  } | null>(null)

  const resolvePendingRefreshes = useCallback(() => {
    pendingRefreshResolversRef.current.splice(0).forEach((resolve) => resolve())

    if (typeof window !== "undefined" && pendingRefreshTimeoutRef.current !== null) {
      window.clearTimeout(pendingRefreshTimeoutRef.current)
      pendingRefreshTimeoutRef.current = null
    }
  }, [])

  useEffect(() => {
    const measure = () => {
      if (homeHeaderRef.current) {
        setHomeHeaderHeight(homeHeaderRef.current.offsetHeight)
      }
    }

    measure()
    window.addEventListener("resize", measure)
    return () => window.removeEventListener("resize", measure)
  }, [])

  useEffect(() => {
    lastScrollTopRef.current = feedScrollRef.current?.scrollTop || 0
    setHomeHeaderHidden(false)
  }, [page])

  useEffect(() => {
    setForYouSessionKey(0)
    lastForYouSessionRefreshRef.current = 0
  }, [authed])

  const getForYouFeedPageKey = useCallback((pageIndex: number, previousPageData: PostsResponse | null) => {
    if (!authed) return null
    if (previousPageData && !previousPageData.nextCursor) return null

    return buildForYouFeedKey(
      pageIndex === 0 ? null : previousPageData?.nextCursor ?? null,
      { sessionKey: forYouSessionKey },
    )
  }, [authed, forYouSessionKey])

  const {
    data: forYouData,
    size: forYouSize,
    setSize: setForYouSize,
    mutate: mutateForYouFeed,
    isValidating: isForYouValidating,
  } = useSWRInfinite<PostsResponse>(
    getForYouFeedPageKey,
    fetcher,
    {
      refreshInterval: 0,
      revalidateFirstPage: true,
      revalidateAll: false,
    },
  )

  const refreshForYouSession = useCallback((force = false) => {
    if (authed !== true || page !== "home" || activeTab !== "for-you") {
      return
    }

    const now = Date.now()
    if (!force && now - lastForYouSessionRefreshRef.current < FOR_YOU_SESSION_REFRESH_MS) {
      return
    }

    lastForYouSessionRefreshRef.current = now
    setForYouSessionKey((current) => current + 1)
  }, [activeTab, authed, page])

  useEffect(() => {
    refreshForYouSession()
  }, [refreshForYouSession])

  useEffect(() => {
    if (authed !== true) {
      return
    }

    const handleResume = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return
      }

      refreshForYouSession()
    }

    if (typeof window !== "undefined") {
      window.addEventListener("focus", handleResume)
    }

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleResume)
    }

    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", handleResume)
      }

      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleResume)
      }
    }
  }, [authed, refreshForYouSession])

  const { data: followingData, mutate: mutateFollowingFeed } = useSWR<PostsResponse>(
    authed && activeTab === "following" ? FOLLOWING_FEED_KEY : null,
    fetcher,
    { refreshInterval: 10000 },
  )

  const forYouFeedPages = useMemo(() => forYouData ?? [], [forYouData])
  const lastForYouPage = forYouFeedPages.at(-1)
  const hasForYouMore = Boolean(lastForYouPage?.nextCursor)
  const isForYouLoadingInitial = authed === true && !forYouData && isForYouValidating
  const isForYouLoadingMore =
    hasForYouMore &&
    isForYouValidating &&
    forYouFeedPages.length > 0 &&
    typeof forYouFeedPages[forYouSize - 1] === "undefined"

  const forYouPosts = useMemo(
    () => dedupePostsById(forYouFeedPages.flatMap((feedPage) => feedPage.posts)),
    [forYouFeedPages],
  )
  const followingPosts: Post[] = followingData?.posts || []
  const feedPosts: Post[] = activeTab === "for-you" ? forYouPosts : followingPosts
  const isFeedLoading =
    activeTab === "for-you"
      ? isForYouLoadingInitial
      : authed === true && activeTab === "following" && !followingData

  useEffect(() => {
    const pending = pendingForYouRefreshRef.current

    if (!pending) {
      return
    }

    if (pending.awaitingValidation) {
      if (isForYouValidating) {
        pending.awaitingValidation = false
      }
      return
    }

    if (!isForYouValidating) {
      pendingForYouRefreshRef.current = null
      resolvePendingRefreshes()
    }
  }, [forYouSessionKey, isForYouValidating, resolvePendingRefreshes])

  useEffect(() => {
    return () => {
      resolvePendingRefreshes()
    }
  }, [resolvePendingRefreshes])

  const refreshActiveFeed = useCallback(() => {
    if (authed !== true || page !== "home") {
      return Promise.resolve()
    }

    return new Promise<void>((resolve) => {
      pendingRefreshResolversRef.current.push(resolve)

      if (typeof window !== "undefined") {
        if (pendingRefreshTimeoutRef.current !== null) {
          window.clearTimeout(pendingRefreshTimeoutRef.current)
        }

        pendingRefreshTimeoutRef.current = window.setTimeout(() => {
          pendingForYouRefreshRef.current = null
          resolvePendingRefreshes()
        }, 3500)
      }

      if (activeTab === "for-you") {
        pendingForYouRefreshRef.current = { awaitingValidation: true }
        lastForYouSessionRefreshRef.current = Date.now()
        setForYouSessionKey((current) => current + 1)
        return
      }

      void mutateFollowingFeed()
        .catch(() => {
          // Following refresh should fail soft and keep the current UI stable.
        })
        .finally(() => {
          resolvePendingRefreshes()
        })
    })
  }, [activeTab, authed, mutateFollowingFeed, page, resolvePendingRefreshes])

  const handleFeedScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    if (page !== "home") return

    const { clientHeight, scrollHeight, scrollTop } = event.currentTarget
    const current = scrollTop
    const last = lastScrollTopRef.current
    const delta = current - last

    if (current < 8) {
      setHomeHeaderHidden(false)
    } else if (delta > 8) {
      setHomeHeaderHidden(true)
    } else if (delta < -8) {
      setHomeHeaderHidden(false)
    }

    if (
      activeTab === "for-you" &&
      hasForYouMore &&
      !isForYouLoadingMore &&
      scrollHeight - (scrollTop + clientHeight) < 480
    ) {
      void setForYouSize((size) => size + 1)
    }

    lastScrollTopRef.current = current
  }, [activeTab, hasForYouMore, isForYouLoadingMore, page, setForYouSize])

  return {
    activeTab,
    setActiveTab,
    homeHeaderHidden,
    homeHeaderHeight,
    homeHeaderRef,
    feedScrollRef,
    handleFeedScroll,
    forYouFeedPages,
    forYouSize,
    setForYouSize,
    mutateForYouFeed,
    followingData,
    feedPosts,
    isFeedLoading,
    hasForYouMore,
    isForYouLoadingMore,
    isForYouValidating,
    refreshActiveFeed,
  }
}
