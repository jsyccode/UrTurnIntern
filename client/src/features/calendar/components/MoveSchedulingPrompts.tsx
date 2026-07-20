import { useState, type FormEvent } from 'react'
import { useToast } from '@/components/toastContext'
import type { Application } from '@/features/applications/types'
import { freeBusyNotice, formatConflictRange, type Conflict, type ConflictCheck } from '@/features/calendar/conflicts'
import type { CalendarEventStatus } from '@/features/calendar/types'
import { Button } from '@/components/ui/button'

// Shared "move card to Interview/OA" scheduling prompts. Any status change that
// needs a `calendar_events` row (interview = timed event with optional FreeBusy
// conflict check; OA = all-day deadline) should go through one of these, rather
// than setting `applications.status` directly — see KanbanBoard's drag-to-column
// flow (the original home of these two components) and the notifications
// suggestion-accept flow, both of which render these.

const TODAY = toLocalDateKey(new Date())

function toLocalDateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function InterviewMovePrompt({
  application,
  googleWillCheck,
  onCancel,
  onConfirm,
  onCheckConflicts,
}: {
  application: Application
  googleWillCheck: boolean
  onCancel: () => void
  onConfirm: (startsAt: string, endsAt: string | null, status: CalendarEventStatus) => Promise<void>
  onCheckConflicts: (startsAt: string, endsAt: string | null) => Promise<ConflictCheck>
}) {
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const [saving, setSaving] = useState(false)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 'form' = pick a time; 'conflicts' = clashes found, choose how to proceed.
  const [phase, setPhase] = useState<'form' | 'conflicts'>('form')
  const [conflicts, setConflicts] = useState<Conflict[]>([])
  const [googleChecked, setGoogleChecked] = useState(false)
  const [pendingStartsAt, setPendingStartsAt] = useState('')
  const [pendingEndsAt, setPendingEndsAt] = useState<string | null>(null)
  const { showToast } = useToast()

  // Write the event, then close (parent unmounts this on success). Errors keep
  // the modal open so they stay visible.
  async function commit(startsAt: string, endsAt: string | null, status: CalendarEventStatus) {
    setSaving(true)
    setError(null)
    try {
      await onConfirm(startsAt, endsAt, status)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule interview')
      setSaving(false)
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!date || !time) {
      setError('Enter the interview date and start time.')
      return
    }
    if (date < TODAY) {
      setError('Interview date cannot be in the past.')
      return
    }
    if (endTime && endTime <= time) {
      setError('End time must be after the start time.')
      return
    }

    const startsAt = new Date(`${date}T${time}`).toISOString()
    // Optional: if left blank the server defaults to a 1-hour event.
    const endsAt = endTime ? new Date(`${date}T${endTime}`).toISOString() : null
    setError(null)
    setChecking(true)
    try {
      const result = await onCheckConflicts(startsAt, endsAt)
      if (result.conflicts.length > 0) {
        setConflicts(result.conflicts)
        setGoogleChecked(result.googleChecked)
        setPendingStartsAt(startsAt)
        setPendingEndsAt(endsAt)
        setPhase('conflicts')
        return
      }
      const notice = freeBusyNotice(result.googleChecked)
      showToast(notice.message, notice.type)
      await commit(startsAt, endsAt, 'confirmed')
    } catch {
      // The availability check is advisory; if it fails (e.g. offline) don't
      // block the user — just schedule it, but say the check didn't run.
      showToast("Couldn't check for conflicts — scheduling anyway.", 'info')
      await commit(startsAt, endsAt, 'confirmed')
    } finally {
      setChecking(false)
    }
  }

  const busy = saving || checking

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/30 p-4">
      {phase === 'form' ? (
        <form
          onSubmit={handleSubmit}
          className="w-full max-w-sm rounded-2xl border border-app-border bg-app-panel p-5 shadow-xl"
        >
          <h2 className="text-base font-semibold text-app-ink">Schedule interview</h2>
          <p className="mt-1 text-sm text-app-muted">
            {application.company} · {application.role}
          </p>

          <label className="mt-4 block">
            <span className="mb-1 block text-xs font-medium text-app-body">Interview date</span>
            <input
              type="date"
              min={TODAY}
              value={date}
              onChange={(event) => setDate(event.target.value)}
              required
              autoFocus
              className="w-full rounded-lg border border-app-border px-3 py-2 text-sm"
            />
          </label>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label>
              <span className="mb-1 block text-xs font-medium text-app-body">Start time</span>
              <input
                type="time"
                value={time}
                onChange={(event) => setTime(event.target.value)}
                required
                className="w-full rounded-lg border border-app-border px-3 py-2 text-sm"
              />
            </label>
            <label>
              <span className="mb-1 block text-xs font-medium text-app-body">
                End time <span className="font-normal text-app-faint">(optional)</span>
              </span>
              <input
                type="time"
                value={endTime}
                onChange={(event) => setEndTime(event.target.value)}
                className="w-full rounded-lg border border-app-border px-3 py-2 text-sm"
              />
            </label>
          </div>

          <p className={`mt-3 text-[11px] ${googleWillCheck ? 'text-app-success' : 'text-app-warning'}`}>
            {googleWillCheck
              ? '✓ Google connected — clashes with your calendar will be flagged'
              : '⚠ Google not connected — only your in-app events are checked'}
          </p>

          {error && <p className="mt-2 text-xs text-app-danger">{error}</p>}

          <div className="mt-5 flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={onCancel}
              disabled={busy}
              className="h-auto w-auto rounded-lg border border-app-border px-3 py-2 text-xs font-medium text-app-body hover:bg-app-bg disabled:opacity-50"
            >
              Cancel move
            </Button>
            <Button
              type="submit"
              variant="ghost"
              disabled={busy || !date || !time}
              className="h-auto w-auto rounded-lg bg-cyan-600 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-700 disabled:opacity-50"
            >
              {checking ? 'Checking…' : 'Schedule & move'}
            </Button>
          </div>
        </form>
      ) : (
        <div className="w-full max-w-sm rounded-2xl border border-app-border bg-app-panel p-5 shadow-xl">
          <h2 className="text-base font-semibold text-app-warning">Time conflict</h2>
          <p className="mt-1 text-sm text-app-muted">
            This time overlaps {conflicts.length} existing{' '}
            {conflicts.length === 1 ? 'event' : 'events'}
            {googleChecked ? ' (incl. your Google calendar)' : ''}:
          </p>

          <ul className="mt-3 space-y-1.5 max-h-40 overflow-y-auto">
            {conflicts.map((c, i) => (
              <li
                key={i}
                className="rounded-lg border border-amber-400/25 bg-amber-400/10 px-2.5 py-1.5"
              >
                <p className="text-xs font-medium text-app-ink truncate">{c.title}</p>
                <p className="text-[11px] text-app-muted">{formatConflictRange(c.start, c.end)}</p>
              </li>
            ))}
          </ul>

          {!googleChecked && (
            <p className="mt-2 text-[11px] text-app-faint">
              Checked your in-app events only (Google Calendar not connected).
            </p>
          )}

          {error && <p className="mt-3 text-xs text-app-danger">{error}</p>}

          <div className="mt-5 flex flex-col gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => commit(pendingStartsAt, pendingEndsAt, 'confirmed')}
              disabled={busy}
              className="h-auto w-auto rounded-lg bg-cyan-600 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-700 disabled:opacity-50"
            >
              {saving ? 'Scheduling…' : 'Schedule anyway'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => commit(pendingStartsAt, pendingEndsAt, 'proposed')}
              disabled={busy}
              className="h-auto w-auto rounded-lg border border-app-border px-3 py-2 text-xs font-medium text-app-body hover:bg-app-bg disabled:opacity-50"
            >
              Keep in app only (don't add to Google)
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setPhase('form')
                setError(null)
              }}
              disabled={busy}
              className="h-auto w-auto rounded-lg px-3 py-2 text-xs font-medium text-app-muted hover:bg-app-bg disabled:opacity-50"
            >
              Change date &amp; time
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

export function OaMovePrompt({
  application,
  onCancel,
  onConfirm,
}: {
  application: Application
  onCancel: () => void
  onConfirm: (deadline: string) => Promise<void>
}) {
  const [deadline, setDeadline] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!deadline) {
      setError('Enter the online assessment deadline.')
      return
    }
    if (deadline < TODAY) {
      setError('OA deadline cannot be in the past.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await onConfirm(deadline)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to set OA deadline')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/30 p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-2xl border border-app-border bg-app-panel p-5 shadow-xl"
      >
        <h2 className="text-base font-semibold text-app-ink">Set online assessment deadline</h2>
        <p className="mt-1 text-sm text-app-muted">
          {application.company} · {application.role}
        </p>

        <label className="mt-4 block">
          <span className="mb-1 block text-xs font-medium text-app-body">OA deadline</span>
          <input
            type="date"
            min={TODAY}
            value={deadline}
            onChange={(event) => setDeadline(event.target.value)}
            required
            autoFocus
            className="w-full rounded-lg border border-app-border px-3 py-2 text-sm"
          />
        </label>

        {error && <p className="mt-3 text-xs text-app-danger">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={onCancel}
            disabled={saving}
            className="h-auto w-auto rounded-lg border border-app-border px-3 py-2 text-xs font-medium text-app-body hover:bg-app-bg disabled:opacity-50"
          >
            Cancel move
          </Button>
          <Button
            type="submit"
            variant="ghost"
            disabled={saving || !deadline}
            className="h-auto w-auto rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
          >
            {saving ? 'Moving…' : 'Set deadline & move'}
          </Button>
        </div>
      </form>
    </div>
  )
}
