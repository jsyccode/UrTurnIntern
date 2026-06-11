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
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-10 p-4">
      <div className="bg-white border border-gray-100 rounded-2xl max-w-md w-full max-h-[90vh] flex flex-col">
        <div className="p-5 pb-3 flex items-start justify-between gap-4 border-b border-gray-100">
          <div>
            <h2 className="text-base font-semibold">{event.title}</h2>
            <p className="text-sm text-gray-500 capitalize">{event.eventType}</p>
          </div>
          <button onClick={onClose} className="text-xs text-gray-500 hover:text-gray-900">
            Close
          </button>
        </div>

        <div className="p-5 space-y-2 text-sm overflow-y-auto">
          <Row label="Date" value={formatDateLong(dateKey)} />
          <Row label="Time" value={timeLabel} />
          <Row label="Status" value={event.status} capitalize />
          {event.description && (
            <div>
              <p className="text-xs font-medium text-gray-500 mb-1">Description</p>
              <p className="text-sm text-gray-700 whitespace-pre-wrap">{event.description}</p>
            </div>
          )}
        </div>

        {onDelete && (
          <div className="p-4 border-t border-gray-100 flex justify-end">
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
              className="text-xs px-3 py-1.5 border border-red-200 text-red-600 rounded-lg hover:bg-red-50 transition-colors disabled:opacity-50"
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
      <span className="text-xs font-medium text-gray-500">{label}</span>
      <span className={`text-right text-gray-800 ${capitalize ? 'capitalize' : ''}`}>{value}</span>
    </div>
  )
}
