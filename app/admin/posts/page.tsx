import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { AdminActionDialog } from '@/app/admin/_components/admin-action-dialog'
import { AdminBadge, EmptyState, formatAdminDate, getParam, toSearchParams } from '@/app/admin/_components/admin-display'
import { getAdminContext, getAdminPost, hasAdminWriteAccess, listAdminPosts } from '@/lib/admin'

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

function selectionHref(params: URLSearchParams, id: string) {
  const next = new URLSearchParams(params)
  next.set('selected', id)
  return `/admin/posts?${next.toString()}`
}

export default async function AdminPostsPage({ searchParams }: PageProps) {
  const context = await getAdminContext()
  if (!context.ok) notFound()

  const rawParams = await searchParams
  const params = toSearchParams(rawParams)
  const posts = await listAdminPosts(params)
  const selectedId = getParam(rawParams, 'selected') || posts[0]?.id || ''
  const selected = selectedId
    ? posts.find((post) => post.id === selectedId) ?? await getAdminPost(selectedId)
    : null
  const canWrite = hasAdminWriteAccess(context.admin.role)

  return (
    <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold">Posts</h1>
            <p className="text-sm text-muted-foreground">Moderation status without editing user text.</p>
          </div>
          <form className="flex flex-wrap gap-2" action="/admin/posts">
            <Input name="q" defaultValue={getParam(rawParams, 'q')} placeholder="Search posts" className="w-56" />
            <select name="filter" defaultValue={getParam(rawParams, 'filter')} className="h-9 rounded-md border border-input bg-transparent px-3 text-sm">
              <option value="">All posts</option>
              <option value="reported">reported</option>
              <option value="hidden">hidden</option>
              <option value="deleted">deleted</option>
              <option value="sensitive">sensitive</option>
              <option value="visible">visible</option>
            </select>
            <Button type="submit" variant="secondary">Apply</Button>
          </form>
        </div>

        {posts.length === 0 ? (
          <EmptyState label="No posts found" />
        ) : (
          <div className="rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Post</TableHead>
                  <TableHead>Author</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Reports</TableHead>
                  <TableHead>Sensitive</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {posts.map((post) => (
                  <TableRow key={post.id}>
                    <TableCell className="max-w-[360px] whitespace-normal">
                      <Link className="font-medium text-primary hover:underline" href={selectionHref(params, post.id)}>
                        {post.content_preview || 'Empty post'}
                      </Link>
                    </TableCell>
                    <TableCell>@{post.username}</TableCell>
                    <TableCell><AdminBadge value={post.status} /></TableCell>
                    <TableCell>{post.reports_count}</TableCell>
                    <TableCell>{post.is_sensitive ? 'yes' : 'no'}</TableCell>
                    <TableCell>{formatAdminDate(post.created_at)}</TableCell>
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
              <h2 className="text-lg font-semibold">Post detail</h2>
              <p className="text-sm text-muted-foreground">@{selected.username} · {formatAdminDate(selected.created_at)}</p>
            </div>
            <p className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md border border-border bg-background p-3 text-sm">
              {selected.content || 'Empty post'}
            </p>
            <dl className="grid gap-3 text-sm">
              <div><dt className="text-muted-foreground">ID</dt><dd className="break-all font-mono text-xs">{selected.id}</dd></div>
              <div><dt className="text-muted-foreground">Status</dt><dd><AdminBadge value={selected.status} /></dd></div>
              <div><dt className="text-muted-foreground">Hidden by</dt><dd>{selected.hidden_by_username ?? '—'}</dd></div>
              <div><dt className="text-muted-foreground">Hidden at</dt><dd>{formatAdminDate(selected.hidden_at)}</dd></div>
              <div><dt className="text-muted-foreground">Hidden reason</dt><dd>{selected.hidden_reason ?? '—'}</dd></div>
            </dl>
            <div className="flex flex-wrap gap-2 border-t border-border pt-4">
              {selected.status === 'hidden' ? (
                <AdminActionDialog
                  label="Restore"
                  title="Restore post"
                  description="Return this post to visible moderation status."
                  endpoint={`/api/admin/posts/${selected.id}`}
                  payload={{ action: 'restore' }}
                  variant="secondary"
                  disabled={!canWrite}
                />
              ) : (
                <AdminActionDialog
                  label="Hide"
                  title="Hide post"
                  description="Hide this post without editing its text."
                  endpoint={`/api/admin/posts/${selected.id}`}
                  payload={{ action: 'hide' }}
                  variant="destructive"
                  disabled={!canWrite}
                />
              )}
              {selected.is_sensitive ? (
                <AdminActionDialog
                  label="Unmark sensitive"
                  title="Unmark sensitive"
                  description="Remove sensitive flag from this post."
                  endpoint={`/api/admin/posts/${selected.id}`}
                  payload={{ action: 'unmark_sensitive' }}
                  disabled={!canWrite}
                />
              ) : (
                <AdminActionDialog
                  label="Mark sensitive"
                  title="Mark sensitive"
                  description="Add sensitive flag to this post."
                  endpoint={`/api/admin/posts/${selected.id}`}
                  payload={{ action: 'mark_sensitive' }}
                  disabled={!canWrite}
                />
              )}
              {!canWrite ? <p className="text-xs text-muted-foreground">Read-only role</p> : null}
            </div>
          </>
        ) : (
          <EmptyState label="Select a post" />
        )}
      </aside>
    </section>
  )
}
