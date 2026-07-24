import { useState } from 'react'
import type { CalendarEvent } from '../types'
import { formatDateLong, formatTime, toDateKey } from '../dateUtils'
import { Button } from '@/components/ui/button'

interface Props {
  event: CalendarEvent
  onClose: () => void
  onDelete?: () => void | Promise<void>
}

// Full details for a single event (bullet 4), with a delete action.
export function EventDetailsModal({ event, onClose, onDelete }: Props) {
  const [deleting, setDeleting] = useState(false)
  const dateKey = toDateKey(new Date(event.startsAt))

  const timeLabel = event.allDay
    ? 'All day'
    : `${formatTime(event.startsAt)}${event.endsAt ? ` – ${formatTime(event.endsAt)}` : ''}`

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-10 p-4">
      <div className="bg-app-panel border border-app-border rounded-2xl max-w-md w-full max-h-[90vh] flex flex-col">
        <div className="p-5 pb-3 flex items-start justify-between gap-4 border-b border-app-border">
          <div className="min-w-0">
            <h2 className="text-base font-semibold break-words">{event.title}</h2>
            <p className="text-sm text-app-muted capitalize">{event.eventType}</p>
          </div>
          <Button variant="ghost" onClick={onClose} className="h-auto w-auto shrink-0 text-xs text-app-muted hover:text-app-ink">
            Close
          </Button>
        </div>

        <div className="p-5 space-y-2 text-sm overflow-y-auto">
          <Row label="Date" value={formatDateLong(dateKey)} />
          <Row label="Time" value={timeLabel} />
          <Row label="Status" value={event.status} capitalize />
          {event.description && (
            <div>
              <p className="text-xs font-medium text-app-muted mb-1">Description</p>
              <p className="text-sm text-app-body whitespace-pre-wrap break-words">{event.description}</p>
            </div>
          )}
        </div>

        {onDelete && (
          <div className="p-4 border-t border-app-border flex justify-end">
            <Button
              variant="ghost"
              onClick={async () => {
                setDeleting(true)
                try {
                  await onDelete?.()
                } finally {
                  setDeleting(false)
                }
              }}
              disabled={deleting}
              className="h-auto w-auto text-xs px-3 py-1.5 border border-red-200 text-red-600 rounded-lg hover:bg-red-400/10 transition-colors disabled:opacity-50"
            >
              {deleting ? 'Deleting…' : 'Delete event'}
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

function Row({
  label,
  value,
  capitalize = false,
}: {
  label: string
  value: string
  capitalize?: boolean
}) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-xs font-medium text-app-muted">{label}</span>
      <span className={`text-right text-app-ink ${capitalize ? 'capitalize' : ''}`}>{value}</span>
    </div>
  )
}
