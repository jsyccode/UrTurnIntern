import { useCallback, useEffect, useState } from 'react'
import { api, ApiError } from '@/lib/api'
import type { EmailNotification, EmailScanResult, GoogleMailStatus } from '../types'

type SuggestionAction = 'accept' | 'dismiss'

export function useGoogleMail(accessToken: string) {
  const [status, setStatus] = useState<GoogleMailStatus | null>(null)
  const [notifications, setNotifications] = useState<EmailNotification[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refreshStatus = useCallback(async () => {
    const nextStatus = await api<GoogleMailStatus>('/api/google-mail/status', { accessToken })
    setStatus(nextStatus)
    return nextStatus
  }, [accessToken])

  const refreshNotifications = useCallback(async () => {
    const data = await api<EmailNotification[]>('/api/google-mail/notifications', { accessToken })
    setNotifications(data)
    return data
  }, [accessToken])

  const refresh = useCallback(async () => {
    setError(null)
    setLoading(true)
    try {
      await Promise.all([refreshStatus(), refreshNotifications()])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load notifications')
    } finally {
      setLoading(false)
    }
  }, [refreshNotifications, refreshStatus])

  useEffect(() => {
    void Promise.resolve().then(refresh)
  }, [refresh])

  async function scan(): Promise<EmailScanResult | null> {
    setBusy(true)
    setError(null)
    try {
      const result = await api<EmailScanResult>('/api/google-mail/scan', {
        method: 'POST',
        accessToken,
      })
      await refreshNotifications()
      return result
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to scan Gmail')
      return null
    } finally {
      setBusy(false)
    }
  }

  async function markRead(id: string) {
    const updated = await api<EmailNotification>(`/api/google-mail/notifications/${id}/read`, {
      method: 'PATCH',
      accessToken,
    })
    setNotifications((prev) => prev.map((item) => (item.id === id ? updated : item)))
  }

  // Persists read state for every currently-unread notification without
  // touching local `notifications` state — callers that want the "new"
  // highlight to stay visible for this viewing session (see
  // NotificationsPage) rely on that local state staying untouched here.
  const markAllRead = useCallback(async () => {
    await api<void>('/api/google-mail/notifications/read-all', {
      method: 'PATCH',
      accessToken,
    })
  }, [accessToken])

  async function resolveSuggestion(id: string, action: SuggestionAction) {
    try {
      const updated = await api<EmailNotification>(`/api/google-mail/notifications/${id}/suggestion`, {
        method: 'POST',
        accessToken,
        body: { action },
      })
      setNotifications((prev) => prev.map((item) => (item.id === id ? updated : item)))
    } catch (err) {
      // 410 = the matched application was deleted since the suggestion was made.
      // The server already dismissed the suggestion server-side; refetch to
      // pick up that state instead of surfacing a confusing error.
      if (err instanceof ApiError && err.status === 410) {
        await refreshNotifications()
        return
      }
      throw err
    }
  }

  return {
    status,
    notifications,
    loading,
    busy,
    error,
    refresh,
    scan,
    markRead,
    markAllRead,
    resolveSuggestion,
  }
}
