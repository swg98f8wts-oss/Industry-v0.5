import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { AdminActionDialog, AdminRoleDialog } from '@/app/admin/_components/admin-action-dialog'
import { AdminDetailDialog } from '@/app/admin/_components/admin-detail-dialog'
import { AdminBadge, EmptyState, formatAdminDate, getParam, toSearchParams } from '@/app/admin/_components/admin-display'
import { getAdminContext, getAdminUser, listAdminUsers } from '@/lib/admin'

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

function selectionHref(params: URLSearchParams, id: string) {
  const next = new URLSearchParams(params)
  next.set('selected', id)
  return `/admin/users?${next.toString()}`
}

function closeHref(params: URLSearchParams) {
  const next = new URLSearchParams(params)
  next.delete('selected')
  const query = next.toString()
  return query ? `/admin/users?${query}` : '/admin/users'
}

export default async function AdminUsersPage({ searchParams }: PageProps) {
  const context = await getAdminContext()
  if (!context.ok) notFound()

  const rawParams = await searchParams
  const params = toSearchParams(rawParams)
  const users = await listAdminUsers(params)
  const selectedId = getParam(rawParams, 'selected')
  const selected = selectedId
    ? users.find((user) => user.id === selectedId) ?? await getAdminUser(selectedId)
    : null
  const canChangeRoles = context.admin.role === 'owner' || context.admin.role === 'admin'
  const canModerate = context.admin.role === 'owner' || context.admin.role === 'admin' || context.admin.role === 'moderator'

  return (
    <section className="space-y-4">
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold">Users</h1>
            <p className="text-sm text-muted-foreground">Safe account fields only.</p>
          </div>
          <form className="flex flex-wrap gap-2" action="/admin/users">
            <Input name="q" defaultValue={getParam(rawParams, 'q')} placeholder="Search users" className="w-56" />
            <select name="role" defaultValue={getParam(rawParams, 'role')} className="h-9 rounded-md border border-input bg-transparent px-3 text-sm">
              <option value="">All roles</option>
              <option value="user">user</option>
              <option value="editor">editor</option>
              <option value="moderator">moderator</option>
              <option value="admin">admin</option>
              <option value="owner">owner</option>
            </select>
            <select name="status" defaultValue={getParam(rawParams, 'status')} className="h-9 rounded-md border border-input bg-transparent px-3 text-sm">
              <option value="">All statuses</option>
              <option value="active">active</option>
              <option value="limited">limited</option>
              <option value="suspended">suspended</option>
            </select>
            <Button type="submit" variant="secondary">Apply</Button>
          </form>
        </div>

        {users.length === 0 ? (
          <EmptyState label="No users found" />
        ) : (
          <div className="rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>User</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Posts</TableHead>
                  <TableHead>Reports</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell>
                      <Link className="font-medium text-primary hover:underline" href={selectionHref(params, user.id)}>
                        @{user.username}
                      </Link>
                      <div className="text-xs text-muted-foreground">{user.display_name}</div>
                    </TableCell>
                    <TableCell>{user.email}</TableCell>
                    <TableCell><AdminBadge value={user.role} /></TableCell>
                    <TableCell><AdminBadge value={user.status} /></TableCell>
                    <TableCell>{user.posts_count}</TableCell>
                    <TableCell>{user.reports_count}</TableCell>
                    <TableCell>{formatAdminDate(user.created_at)}</TableCell>
                    <TableCell>
                      <Button asChild variant="outline" size="sm">
                        <Link href={selectionHref(params, user.id)}>Open</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      {selected ? (
        <AdminDetailDialog
          title={`@${selected.username}`}
          description={selected.display_name}
          closeHref={closeHref(params)}
        >
          <div className="space-y-4">
            <div>
              <p className="text-sm text-muted-foreground">Account moderation</p>
            </div>
            <dl className="grid gap-3 text-sm">
              <div><dt className="text-muted-foreground">ID</dt><dd className="break-all font-mono text-xs">{selected.id}</dd></div>
              <div><dt className="text-muted-foreground">Email</dt><dd>{selected.email}</dd></div>
              <div><dt className="text-muted-foreground">Role</dt><dd><AdminBadge value={selected.role} /></dd></div>
              <div><dt className="text-muted-foreground">Status</dt><dd><AdminBadge value={selected.status} /></dd></div>
              <div><dt className="text-muted-foreground">Suspended at</dt><dd>{formatAdminDate(selected.suspended_at)}</dd></div>
              <div><dt className="text-muted-foreground">Reason</dt><dd>{selected.suspension_reason ?? '—'}</dd></div>
            </dl>
            <div className="flex flex-wrap gap-2 border-t border-border pt-4">
              <AdminRoleDialog userId={selected.id} currentRole={selected.role} disabled={!canChangeRoles} />
              {selected.status === 'suspended' ? (
                <AdminActionDialog
                  label="Unsuspend"
                  title="Unsuspend user"
                  description={`Restore @${selected.username} to active status.`}
                  endpoint={`/api/admin/users/${selected.id}`}
                  payload={{ action: 'unsuspend' }}
                  variant="secondary"
                  disabled={!canModerate}
                />
              ) : (
                <AdminActionDialog
                  label="Suspend"
                  title="Suspend user"
                  description={`Block @${selected.username} from normal account activity.`}
                  endpoint={`/api/admin/users/${selected.id}`}
                  payload={{ action: 'suspend' }}
                  variant="destructive"
                  disabled={!canModerate}
                />
              )}
              {selected.status === 'limited' ? (
                <AdminActionDialog
                  label="Unlimit"
                  title="Remove limit"
                  description={`Return @${selected.username} to active status.`}
                  endpoint={`/api/admin/users/${selected.id}`}
                  payload={{ action: 'unlimit' }}
                  variant="secondary"
                  disabled={!canModerate}
                />
              ) : (
                <AdminActionDialog
                  label="Limit"
                  title="Limit user"
                  description={`Apply limited moderation status to @${selected.username}.`}
                  endpoint={`/api/admin/users/${selected.id}`}
                  payload={{ action: 'limit' }}
                  variant="outline"
                  disabled={!canModerate}
                />
              )}
              {!canModerate ? <p className="text-xs text-muted-foreground">Read-only role</p> : null}
            </div>
          </div>
        </AdminDetailDialog>
      ) : null}
    </section>
  )
}
