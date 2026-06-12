import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import type { CalendarEvent, CreateCalendarEventInput } from '@/features/calendar/types'

// Hook: `useCalendarEvents`
// Loads/creates/updates/deletes calendar events for the authenticated user.
// The server returns DTOs that already match the `CalendarEvent` shape, so no
// mapping is needed (unlike `useApplications`).

function byStartsAt(a: CalendarEvent, b: CalendarEvent) {
  return new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
}

export function useCalendarEvents(accessToken: string | null) {
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!accessToken) return []
    setLoading(true)
    setError(null)
    try {
      const data = await api<{ events: CalendarEvent[] }>('/api/calendar-events', {
        accessToken,
      })
      setEvents(data.events)
      return data.events
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load events')
      return []
    } finally {
      setLoading(false)
    }
  }, [accessToken])

  useEffect(() => {
    void Promise.resolve().then(refresh)
  }, [refresh])

  const create = useCallback(
    async (input: CreateCalendarEventInput) => {
      if (!accessToken) throw new Error('Not authenticated')
      const data = await api<{ event: CalendarEvent }>('/api/calendar-events', {
        method: 'POST',
        accessToken,
        body: input,
      })
      setEvents((prev) => [...prev, data.event].sort(byStartsAt))
      return data.event
    },
    [accessToken]
  )

  const update = useCallback(
    async (id: string, patch: Partial<CreateCalendarEventInput>) => {
      if (!accessToken) throw new Error('Not authenticated')
      const data = await api<{ event: CalendarEvent }>(`/api/calendar-events/${id}`, {
        method: 'PATCH',
        accessToken,
        body: patch,
      })
      setEvents((prev) => prev.map((e) => (e.id === id ? data.event : e)).sort(byStartsAt))
      return data.event
    },
    [accessToken]
  )

  const remove = useCallback(
    async (id: string) => {
      if (!accessToken) throw new Error('Not authenticated')
      await api<void>(`/api/calendar-events/${id}`, { method: 'DELETE', accessToken })
      setEvents((prev) => prev.filter((e) => e.id !== id))
    },
    [accessToken]
  )

  return { events, loading, error, refresh, create, update, remove }
}
