import type { ReactNode } from "react"

import IndustryShell from "@/components/app/industry-shell"

export default function AppLayout({ children }: { children: ReactNode }) {
  return <IndustryShell>{children}</IndustryShell>
}
