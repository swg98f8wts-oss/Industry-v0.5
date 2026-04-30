import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Activity, FileWarning, MessageSquareWarning, UserRoundCheck, UserRoundPlus } from 'lucide-react'
import { getAdminContext, getAdminStats } from '@/lib/admin'

const statCards = [
  { key: 'total_users', label: 'Total users', icon: UserRoundCheck },
  { key: 'new_users_24h', label: 'New users 24h', icon: UserRoundPlus },
  { key: 'total_posts', label: 'Total posts', icon: Activity },
  { key: 'posts_24h', label: 'Posts 24h', icon: Activity },
  { key: 'open_reports', label: 'Open reports', icon: MessageSquareWarning },
  { key: 'moderated_users', label: 'Limited / suspended users', icon: UserRoundCheck },
  { key: 'hidden_posts', label: 'Hidden posts', icon: FileWarning },
] as const

export default async function AdminDashboardPage() {
  const context = await getAdminContext()
  if (!context.ok) notFound()

  const stats = await getAdminStats()

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-muted-foreground">Operational moderation snapshot.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map((card) => {
          const Icon = card.icon
          return (
            <Link
              key={card.key}
              href={card.key === 'open_reports' ? '/admin/reports?status=open' : card.key === 'hidden_posts' ? '/admin/posts?filter=hidden' : '/admin'}
              className="rounded-md border border-border bg-card p-4 hover:bg-secondary/60"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-muted-foreground">{card.label}</span>
                <Icon className="size-4 text-primary" />
              </div>
              <p className="mt-3 text-3xl font-semibold">{stats[card.key].toLocaleString()}</p>
            </Link>
          )
        })}
      </div>
    </section>
  )
}
