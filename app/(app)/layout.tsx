import type { ReactNode } from "react"
import { Suspense } from "react"

import IndustryShell from "@/components/app/industry-shell"

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <IndustryShell>{children}</IndustryShell>
    </Suspense>
  )
}
