import { notFound } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { diffSummary, EmptyState, formatAdminDate, getParam, toSearchParams } from '@/app/admin/_components/admin-display'
import { canViewAudit, getAdminContext, listAdminAuditLogs } from '@/lib/admin'

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function AdminAuditPage({ searchParams }: PageProps) {
  const context = await getAdminContext(['owner', 'admin'])
  if (!context.ok || !canViewAudit(context.admin.role)) notFound()

  const rawParams = await searchParams
  const audit = await listAdminAuditLogs(toSearchParams(rawParams))

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Audit</h1>
          <p className="text-sm text-muted-foreground">Privileged admin writes.</p>
        </div>
        <form className="flex flex-wrap gap-2" action="/admin/audit">
          <Input name="entity_type" defaultValue={getParam(rawParams, 'entity_type')} placeholder="Entity type" className="w-40" />
          <Input name="action" defaultValue={getParam(rawParams, 'action')} placeholder="Action" className="w-52" />
          <Button type="submit" variant="secondary">Apply</Button>
        </form>
      </div>

      {audit.length === 0 ? (
        <EmptyState label="No audit records found" />
      ) : (
        <div className="rounded-md border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Admin</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Diff</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {audit.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell>{formatAdminDate(entry.created_at)}</TableCell>
                  <TableCell>{entry.admin_username ? `@${entry.admin_username}` : '—'}</TableCell>
                  <TableCell>{entry.action}</TableCell>
                  <TableCell>
                    <div>{entry.entity_type}</div>
                    <div className="break-all font-mono text-xs text-muted-foreground">{entry.entity_id}</div>
                  </TableCell>
                  <TableCell className="max-w-[260px] whitespace-normal">{entry.reason ?? '—'}</TableCell>
                  <TableCell className="max-w-[260px] whitespace-normal">{diffSummary(entry.before_json, entry.after_json)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  )
}
