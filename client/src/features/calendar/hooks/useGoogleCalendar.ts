import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { useToast } from '@/components/toastContext'

// `configured` = the server has Google OAuth credentials set.
// `connected`  = this user has linked their Google Calendar.
// `expired`    = a connection exists but its token is dead (needs reconnect).
export type GoogleStatus = {
  configured: boolean
  connected: boolean
  expired?: boolean
}

// Shape of the /sync response we care about (see server SyncResult).
type SyncResponse = { expired?: boolean; skipped?: boolean }

export function useGoogleCalendar(accessToken: string | null) {
  const { showToast } = useToast()
  const [status, setStatus] = useState<GoogleStatus | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Guards against overlapping syncs (rapid status changes fire several). If a
  // sync is requested while one runs, we remember to run once more afterwards so
  // the final state is always reconciled.
  const syncing = useRef(false)
  const syncQueued = useRef(false)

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
    // Load the connection status once on mount. `refresh` flips loading state up
    // front, which is an intentional fetch-on-mount — not the cascading-render
    // anti-pattern this rule guards against.
    // eslint-disable-next-line react-hooks/set-state-in-effect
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
  // server no-ops if the user isn't connected. If the token has died mid-use,
  // the server reports `expired` — refresh status (so the UI shows a Reconnect
  // prompt) and tell the user instead of failing silently.
  const sync = useCallback(async () => {
    if (!accessToken) return
    // Don't let syncs overlap; if one is already running, queue a single re-run.
    if (syncing.current) {
      syncQueued.current = true
      return
    }
    syncing.current = true
    try {
      do {
        syncQueued.current = false
        try {
          const result = await api<SyncResponse>('/api/google-calendar/sync', {
            method: 'POST',
            accessToken,
          })
          if (result?.expired) {
            await refresh()
            showToast('Your Google connection expired — please reconnect.', 'error')
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Google sync failed'
          setError(message)
          showToast(message, 'error')
        }
      } while (syncQueued.current)
    } finally {
      syncing.current = false
    }
  }, [accessToken, refresh, showToast])

  return { status, loading, error, refresh, connect, disconnect, sync }
}
