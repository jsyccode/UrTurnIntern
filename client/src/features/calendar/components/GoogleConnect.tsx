import { useState } from 'react'
import type { GoogleStatus } from '../hooks/useGoogleCalendar'
import { Button } from '@/components/ui/button'

interface Props {
  status: GoogleStatus | null
  onConnect: () => Promise<void>
  onDisconnect: () => Promise<void>
}

// Connect / disconnect Google Calendar. Renders nothing until the server
// reports Google is configured (credentials present), so it stays invisible
// while Phase 2 isn't set up. State is owned by the parent's useGoogleCalendar.
export function GoogleConnect({ status, onConnect, onDisconnect }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!status || !status.configured) return null

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      // Always clear the busy flag — including on success — so after a
      // disconnect the button returns to "Connect Google Calendar" instead of
      // staying stuck on "Connecting…". (For connect, the page is already
      // navigating to Google, so this is harmless.)
      setBusy(false)
    }
  }

  // A connection whose token has died: prompt a reconnect rather than showing a
  // misleading "connected" status. Reconnecting re-runs the OAuth flow.
  if (status.connected && status.expired) {
    return (
      <div className="px-1">
        <div className="flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-1 text-amber-600">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            Google connection expired
          </span>
          <Button
            variant="ghost"
            onClick={() => run(onConnect)}
            disabled={busy}
            className="h-auto w-auto font-medium text-app-accent hover:text-app-accent-strong disabled:opacity-50"
          >
            {busy ? 'Reconnecting…' : 'Reconnect'}
          </Button>
        </div>
        {error && <p className="mt-1 text-[11px] text-red-600">{error}</p>}
      </div>
    )
  }

  return (
    <div className="px-1">
      {status.connected ? (
        <div className="flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-1 text-app-accent">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Google Calendar connected
          </span>
          <Button
            variant="ghost"
            onClick={() => run(onDisconnect)}
            disabled={busy}
            className="h-auto w-auto text-app-faint hover:text-app-body disabled:opacity-50"
          >
            Disconnect
          </Button>
        </div>
      ) : (
        <Button
          variant="ghost"
          onClick={() => run(onConnect)}
          disabled={busy}
          className="h-auto w-full rounded-lg border border-app-border px-2.5 py-1.5 text-xs text-app-body hover:bg-app-bg disabled:opacity-50"
        >
          {busy ? 'Connecting…' : 'Connect Google Calendar'}
        </Button>
      )}
      {error && <p className="mt-1 text-[11px] text-red-600">{error}</p>}
    </div>
  )
}
