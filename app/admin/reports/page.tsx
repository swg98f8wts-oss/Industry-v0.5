import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { AdminActionDialog } from '@/app/admin/_components/admin-action-dialog'
import { AdminBadge, EmptyState, formatAdminDate, getParam, toSearchParams } from '@/app/admin/_components/admin-display'
import { getAdminContext, getAdminReport, hasAdminWriteAccess, listAdminReports } from '@/lib/admin'

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

function selectionHref(params: URLSearchParams, id: string) {
  const next = new URLSearchParams(params)
  next.set('selected', id)
  return `/admin/reports?${next.toString()}`
}

export default async function AdminReportsPage({ searchParams }: PageProps) {
  const context = await getAdminContext()
  if (!context.ok) notFound()

  const rawParams = await searchParams
  const params = toSearchParams(rawParams)
  const reports = await listAdminReports(params)
  const selectedId = getParam(rawParams, 'selected') || reports[0]?.id || ''
  const selected = selectedId
    ? reports.find((report) => report.id === selectedId) ?? await getAdminReport(selectedId)
    : null
  const canWrite = hasAdminWriteAccess(context.admin.role)

  return (
    <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold">Reports</h1>
            <p className="text-sm text-muted-foreground">Existing post and comment report tables.</p>
          </div>
          <form className="flex flex-wrap gap-2" action="/admin/reports">
            <select name="status" defaultValue={getParam(rawParams, 'status')} className="h-9 rounded-md border border-input bg-transparent px-3 text-sm">
              <option value="">All statuses</option>
              <option value="open">open</option>
              <option value="reviewing">reviewing</option>
              <option value="resolved">resolved</option>
              <option value="rejected">rejected</option>
            </select>
            <select name="target_type" defaultValue={getParam(rawParams, 'target_type')} className="h-9 rounded-md border border-input bg-transparent px-3 text-sm">
              <option value="">All targets</option>
              <option value="post">post</option>
              <option value="comment">comment</option>
            </select>
            <Button type="submit" variant="secondary">Apply</Button>
          </form>
        </div>

        {reports.length === 0 ? (
          <EmptyState label="No reports found" />
        ) : (
          <div className="rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Target</TableHead>
                  <TableHead>Reporter</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Preview</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {reports.map((report) => (
                  <TableRow key={report.id}>
                    <TableCell>
                      <Link className="font-medium text-primary hover:underline" href={selectionHref(params, report.id)}>
                        {report.target_type}
                      </Link>
                      <div className="text-xs text-muted-foreground">@{report.target_owner_username}</div>
                    </TableCell>
                    <TableCell>@{report.reporter_username}</TableCell>
                    <TableCell><AdminBadge value={report.status} /></TableCell>
                    <TableCell className="max-w-[320px] whitespace-normal">{report.target_preview || '—'}</TableCell>
                    <TableCell>{formatAdminDate(report.created_at)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      <aside className="space-y-4 rounded-md border border-border bg-card p-4">
        {selected ? (
          <>
            <div>
              <h2 className="text-lg font-semibold">Report detail</h2>
              <p className="text-sm text-muted-foreground">{selected.target_type} · {formatAdminDate(selected.created_at)}</p>
            </div>
            <dl className="grid gap-3 text-sm">
              <div><dt className="text-muted-foreground">Report ID</dt><dd className="break-all font-mono text-xs">{selected.id}</dd></div>
              <div><dt className="text-muted-foreground">Status</dt><dd><AdminBadge value={selected.status} /></dd></div>
              <div><dt className="text-muted-foreground">Reporter</dt><dd>@{selected.reporter_username}</dd></div>
              <div><dt className="text-muted-foreground">Target owner</dt><dd>@{selected.target_owner_username}</dd></div>
              <div><dt className="text-muted-foreground">Target ID</dt><dd className="break-all font-mono text-xs">{selected.target_id}</dd></div>
              <div><dt className="text-muted-foreground">Related post</dt><dd className="break-all font-mono text-xs">{selected.parent_post_id ?? (selected.target_type === 'post' ? selected.target_id : '—')}</dd></div>
              <div><dt className="text-muted-foreground">Moderator</dt><dd>{selected.moderator_username ? `@${selected.moderator_username}` : '—'}</dd></div>
              <div><dt className="text-muted-foreground">Resolved at</dt><dd>{formatAdminDate(selected.resolved_at)}</dd></div>
            </dl>
            <p className="max-h-48 overflow-auto whitespace-pre-wrap rounded-md border border-border bg-background p-3 text-sm">
              {selected.target_preview || '—'}
            </p>
            <div className="rounded-md border border-border bg-background p-3 text-sm">
              <p className="mb-1 text-xs text-muted-foreground">Moderator note</p>
              <p className="whitespace-pre-wrap">{selected.moderator_note || '—'}</p>
            </div>
            <div className="flex flex-wrap gap-2 border-t border-border pt-4">
              {(['open', 'reviewing', 'resolved', 'rejected'] as const).map((status) => (
                <AdminActionDialog
                  key={status}
                  label={status}
                  title={`Set ${status}`}
                  description={`Set report status to ${status}.`}
                  endpoint={`/api/admin/reports/${selected.id}`}
                  payload={{ status }}
                  variant={status === 'rejected' ? 'destructive' : 'outline'}
                  disabled={!canWrite}
                />
              ))}
              <AdminActionDialog
                label="Note"
                title="Moderator note"
                description="Update the moderator note for this report."
                endpoint={`/api/admin/reports/${selected.id}`}
                payload={{ status: selected.status }}
                noteLabel="Moderator note"
                defaultNote={selected.moderator_note}
                disabled={!canWrite}
              />
              <AdminActionDialog
                label="Hide post"
                title="Hide related post"
                description="Hide the reported post or the parent post for a comment report."
                endpoint={`/api/admin/reports/${selected.id}`}
                payload={{ linkedAction: 'hide_post', status: 'resolved' }}
                variant="destructive"
                disabled={!canWrite}
              />
              <AdminActionDialog
                label="Suspend user"
                title="Suspend target owner"
                description={`Suspend @${selected.target_owner_username}.`}
                endpoint={`/api/admin/reports/${selected.id}`}
                payload={{ linkedAction: 'suspend_user', status: 'resolved' }}
                variant="destructive"
                disabled={!canWrite}
              />
              <AdminActionDialog
                label="Reject report"
                title="Reject report"
                description="Reject this report."
                endpoint={`/api/admin/reports/${selected.id}`}
                payload={{ linkedAction: 'reject_report' }}
                disabled={!canWrite}
              />
              {!canWrite ? <p className="text-xs text-muted-foreground">Read-only role</p> : null}
            </div>
          </>
        ) : (
          <EmptyState label="Select a report" />
        )}
      </aside>
    </section>
  )
}
