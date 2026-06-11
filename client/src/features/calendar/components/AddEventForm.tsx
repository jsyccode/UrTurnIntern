import { useState } from 'react'
import type { CalendarEventType, CreateCalendarEventInput } from '../types'

interface Props {
  defaultDate: string // YYYY-MM-DD (the day selected in the calendar)
  onCancel: () => void
  onSubmit: (input: CreateCalendarEventInput) => void | Promise<void>
}

// Minimal create form so the Phase 1 calendar is usable on its own. Builds an
// ISO `startsAt` from the local date (+ time) the user picks.
export function AddEventForm({ defaultDate, onCancel, onSubmit }: Props) {
  const [title, setTitle] = useState('')
  const [eventType, setEventType] = useState<CalendarEventType>('manual')
  const [date, setDate] = useState(defaultDate)
  const [allDay, setAllDay] = useState(false)
  const [time, setTime] = useState('09:00')
  const [description, setDescription] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const startsAt = allDay
        ? new Date(`${date}T00:00:00`).toISOString()
        : new Date(`${date}T${time}:00`).toISOString()
      await onSubmit({
        title: title.trim(),
        eventType,
        startsAt,
        allDay,
        description: description.trim() || null,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add event')
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-10 p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-gray-100 rounded-2xl max-w-md w-full p-5 space-y-3"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Add event</h2>
          <button type="button" onClick={onCancel} className="text-xs text-gray-500 hover:text-gray-900">
            Cancel
          </button>
        </div>

        <Field label="Title">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            placeholder="e.g. Interview with Acme"
            className={inputCls}
          />
        </Field>

        <Field label="Type">
          <select
            value={eventType}
            onChange={(e) => setEventType(e.target.value as CalendarEventType)}
            className={inputCls}
          >
            <option value="manual">Manual</option>
            <option value="interview">Interview</option>
            <option value="deadline">Deadline</option>
          </select>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Date">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              className={inputCls}
            />
          </Field>
          <Field label="Time">
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              disabled={allDay}
              className={`${inputCls} ${allDay ? 'opacity-50' : ''}`}
            />
          </Field>
        </div>

        <label className="flex items-center gap-2 text-sm text-gray-600">
          <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
          All day
        </label>

        <Field label="Description">
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            className={inputCls}
          />
        </Field>

        {error && <p className="text-xs text-red-600">{error}</p>}

        <button
          type="submit"
          disabled={submitting || !title.trim()}
          className="w-full py-2 rounded-lg bg-gray-900 text-white text-sm font-medium disabled:opacity-50"
        >
          {submitting ? 'Adding…' : 'Add event'}
        </button>
      </form>
    </div>
  )
}

const inputCls = 'w-full rounded-lg border border-gray-200 px-2.5 py-2 text-sm'

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-gray-500">{label}</span>
      {children}
    </label>
  )
}
