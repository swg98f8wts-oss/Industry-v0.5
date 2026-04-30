import type { ReactNode } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ShieldCheck } from 'lucide-react'
import { canViewAudit, getAdminContext } from '@/lib/admin'

const navItems = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin/users', label: 'Users' },
  { href: '/admin/posts', label: 'Posts' },
  { href: '/admin/reports', label: 'Reports' },
]

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const context = await getAdminContext()
  if (!context.ok) {
    notFound()
  }

  const links = canViewAudit(context.admin.role)
    ? [...navItems, { href: '/admin/audit', label: 'Audit' }]
    : navItems

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-5 sm:px-6 lg:px-8">
        <header className="flex flex-col gap-4 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-md border border-border bg-secondary">
              <ShieldCheck className="size-5 text-primary" />
            </span>
            <div>
              <p className="text-sm font-semibold">Trust & Safety Team</p>
              <p className="text-xs text-muted-foreground">@{context.admin.username} · {context.admin.role}</p>
            </div>
          </div>
          <nav className="flex flex-wrap gap-2">
            {links.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-md border border-border px-3 py-2 text-sm hover:bg-secondary"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </header>
        {children}
      </div>
    </main>
  )
}
