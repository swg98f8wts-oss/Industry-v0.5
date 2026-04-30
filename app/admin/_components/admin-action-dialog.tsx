'use client'

import { FormEvent, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ShieldAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'

type JsonPayload = Record<string, string | null | undefined>

type AdminActionDialogProps = {
  label: string
  title: string
  description: string
  endpoint: string
  payload: JsonPayload
  variant?: 'default' | 'destructive' | 'outline' | 'secondary' | 'ghost'
  noteLabel?: string
  defaultNote?: string | null
  disabled?: boolean
}

export function AdminActionDialog({
  label,
  title,
  description,
  endpoint,
  payload,
  variant = 'outline',
  noteLabel,
  defaultNote = '',
  disabled = false,
}: AdminActionDialogProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [note, setNote] = useState(defaultNote ?? '')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError(null)

    const body = {
      ...payload,
      reason,
      ...(noteLabel ? { moderator_note: note.trim() || null } : {}),
    }

    try {
      const response = await fetch(endpoint, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await response.json().catch(() => null) as { error?: string } | null
      if (!response.ok) {
        setError(data?.error ?? 'Action failed')
        return
      }

      setOpen(false)
      setReason('')
      router.refresh()
    } catch {
      setError('Action failed')
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant={variant} size="sm" disabled={disabled}>
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldAlert className="size-4" />
            {title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          {noteLabel ? (
            <label className="grid gap-2 text-sm">
              <span className="font-medium">{noteLabel}</span>
              <Textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={2000}
                rows={4}
              />
            </label>
          ) : null}
          <label className="grid gap-2 text-sm">
            <span className="font-medium">Reason</span>
            <Textarea
              required
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              minLength={3}
              maxLength={1000}
              rows={3}
            />
          </label>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" variant={variant === 'destructive' ? 'destructive' : 'default'} disabled={pending}>
              {pending ? 'Working...' : 'Confirm'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

type AdminRoleDialogProps = {
  userId: string
  currentRole: string
  disabled?: boolean
}

export function AdminRoleDialog({ userId, currentRole, disabled = false }: AdminRoleDialogProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [role, setRole] = useState(currentRole)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError(null)

    try {
      const response = await fetch(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role, reason }),
      })
      const data = await response.json().catch(() => null) as { error?: string } | null
      if (!response.ok) {
        setError(data?.error ?? 'Role change failed')
        return
      }

      setOpen(false)
      setReason('')
      router.refresh()
    } catch {
      setError('Role change failed')
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={disabled}>
          Change role
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change role</DialogTitle>
          <DialogDescription>Role updates are audited and cannot remove the last owner.</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          <label className="grid gap-2 text-sm">
            <span className="font-medium">Role</span>
            <select
              className="h-9 rounded-md border border-input bg-transparent px-3 text-sm"
              value={role}
              onChange={(event) => setRole(event.target.value)}
            >
              <option value="user">user</option>
              <option value="editor">editor</option>
              <option value="moderator">moderator</option>
              <option value="admin">admin</option>
              <option value="owner">owner</option>
            </select>
          </label>
          <label className="grid gap-2 text-sm">
            <span className="font-medium">Reason</span>
            <Textarea
              required
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              minLength={3}
              maxLength={1000}
              rows={3}
            />
          </label>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || role === currentRole}>
              {pending ? 'Working...' : 'Confirm'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
