"use client"

import type { ReactNode } from "react"
import { SWRConfig } from "swr"

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <SWRConfig
      value={{
        revalidateOnFocus: false,
        shouldRetryOnError: false,
        errorRetryCount: 0,
        focusThrottleInterval: 30_000,
        dedupingInterval: 4_000,
      }}
    >
      {children}
    </SWRConfig>
  )
}
