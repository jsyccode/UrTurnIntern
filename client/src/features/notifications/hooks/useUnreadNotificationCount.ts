import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'

// Lightweight sibling to useGoogleMail: just the badge count for the sidebar
// Notifications link, so it can live at the App level without mounting the
// full notifications list/scan machinery while the user is on the board.
// Called unconditionally from App.tsx (before the session is confirmed), so
// accessToken may briefly be '' — the fetch is a no-op until then.
export function useUnreadNotificationCount(accessToken: string) {
  const [unreadCount, setUnreadCount] = useState(0)

  const refresh = useCallback(async () => {
    if (!accessToken) return
    const { count } = await api<{ count: number }>('/api/google-mail/notifications/unread-count', {
      accessToken,
    })
    setUnreadCount(count)
  }, [accessToken])

  useEffect(() => {
    // Effect-triggered async work is deferred to a microtask (repo idiom for
    // satisfying react-hooks/set-state-in-effect — see useGoogleMail).
    void Promise.resolve().then(() => refresh().catch(() => undefined))
  }, [refresh])

  return { unreadCount, setUnreadCount, refresh }
}
