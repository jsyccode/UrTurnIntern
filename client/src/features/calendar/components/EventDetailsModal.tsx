import { useState } from 'react'
import type { CalendarEvent } from '../types'
import { formatDateLong, formatTime, toDateKey } from '../dateUtils'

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
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-10 p-4">
      <div className="bg-card border border-border rounded-2xl max-w-md w-full max-h-[90vh] flex flex-col">
        <div className="p-5 pb-3 flex items-start justify-between gap-4 border-b border-border">
          <div>
            <h2 className="text-base font-semibold">{event.title}</h2>
            <p className="text-sm text-muted-foreground capitalize">{event.eventType}</p>
          </div>
          <button onClick={onClose} className="text-xs text-muted-foreground hover:text-foreground">
            Close
          </button>
        </div>

        <div className="p-5 space-y-2 text-sm overflow-y-auto">
          <Row label="Date" value={formatDateLong(dateKey)} />
          <Row label="Time" value={timeLabel} />
          <Row label="Status" value={event.status} capitalize />
          {event.description && (
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">Description</p>
              <p className="text-sm text-foreground whitespace-pre-wrap">{event.description}</p>
            </div>
          )}
        </div>

        {onDelete && (
          <div className="p-4 border-t border-border flex justify-end">
            <button
              onClick={async () => {
                setDeleting(true)
                try {
                  await onDelete?.()
                } finally {
                  setDeleting(false)
                }
              }}
              disabled={deleting}
              className="text-xs px-3 py-1.5 border border-destructive/30 text-destructive rounded-lg hover:bg-destructive/10 transition-colors disabled:opacity-50"
            >
              {deleting ? 'Deleting…' : 'Delete event'}
            </button>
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
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <span className={`text-right text-foreground ${capitalize ? 'capitalize' : ''}`}>{value}</span>
    </div>
  )
}
