import { Badge } from '@/components/ui/badge'

export function formatAdminDate(value: string | null | undefined) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

export function AdminBadge({ value }: { value: string }) {
  const variant = value.includes('suspend') || value.includes('hidden') || value.includes('rejected')
    ? 'destructive'
    : value.includes('open') || value.includes('reviewing') || value.includes('limited')
      ? 'secondary'
      : 'outline'

  return <Badge variant={variant}>{value}</Badge>
}

export function EmptyState({ label }: { label: string }) {
  return (
    <div className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">
      {label}
    </div>
  )
}

export function toSearchParams(input: Record<string, string | string[] | undefined>) {
  const searchParams = new URLSearchParams()
  for (const [key, value] of Object.entries(input)) {
    if (Array.isArray(value)) {
      if (value[0]) searchParams.set(key, value[0])
    } else if (value) {
      searchParams.set(key, value)
    }
  }
  return searchParams
}

export function getParam(input: Record<string, string | string[] | undefined>, key: string) {
  const value = input[key]
  return Array.isArray(value) ? value[0] ?? '' : value ?? ''
}

export function diffSummary(before: Record<string, unknown> | null, after: Record<string, unknown> | null) {
  if (!before && !after) return '—'
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])
  const changed = [...keys].filter((key) => JSON.stringify(before?.[key]) !== JSON.stringify(after?.[key]))
  if (changed.length === 0) return 'No field changes'
  return changed.slice(0, 5).join(', ')
}
