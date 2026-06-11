import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'

// `configured` = the server has Google OAuth credentials set.
// `connected`  = this user has linked their Google Calendar.
export type GoogleStatus = { configured: boolean; connected: boolean }

export function useGoogleCalendar(accessToken: string | null) {
  const [status, setStatus] = useState<GoogleStatus | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!accessToken) return
    setLoading(true)
    setError(null)
    try {
      const data = await api<GoogleStatus>('/api/google-calendar/status', { accessToken })
      setStatus(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Google status')
    } finally {
      setLoading(false)
    }
  }, [accessToken])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // Start the OAuth flow: ask the backend for the consent URL, then send the
  // browser to it. Google redirects back to the app when done.
  const connect = useCallback(async () => {
    if (!accessToken) throw new Error('Not authenticated')
    const data = await api<{ url: string }>('/api/google-calendar/connect', {
      method: 'POST',
      accessToken,
    })
    window.location.href = data.url
  }, [accessToken])

  const disconnect = useCallback(async () => {
    if (!accessToken) throw new Error('Not authenticated')
    await api<void>('/api/google-calendar/connect', { method: 'DELETE', accessToken })
    await refresh()
  }, [accessToken, refresh])

  // Reconcile application deadlines into the Google calendar. Best-effort: the
  // server no-ops if the user isn't connected.
  const sync = useCallback(async () => {
    if (!accessToken) return
    try {
      await api('/api/google-calendar/sync', { method: 'POST', accessToken })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sync failed')
    }
  }, [accessToken])

  return { status, loading, error, refresh, connect, disconnect, sync }
}
