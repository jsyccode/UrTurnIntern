import { useState } from 'react'
import type { GoogleStatus } from '../hooks/useGoogleCalendar'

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
          <span className="flex items-center gap-1 text-status-oa">
            <span className="h-1.5 w-1.5 rounded-full bg-status-oa" />
            Google connection expired
          </span>
          <button
            onClick={() => run(onConnect)}
            disabled={busy}
            className="font-medium text-primary hover:text-primary/80 disabled:opacity-50"
          >
            {busy ? 'Reconnecting…' : 'Reconnect'}
          </button>
        </div>
        {error && <p className="mt-1 text-[11px] text-destructive">{error}</p>}
      </div>
    )
  }

  return (
    <div className="px-1">
      {status.connected ? (
        <div className="flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-1 text-status-offer">
            <span className="h-1.5 w-1.5 rounded-full bg-status-offer" />
            Google Calendar connected
          </span>
          <button
            onClick={() => run(onDisconnect)}
            disabled={busy}
            className="text-muted-foreground/70 hover:text-foreground disabled:opacity-50"
          >
            Disconnect
          </button>
        </div>
      ) : (
        <button
          onClick={() => run(onConnect)}
          disabled={busy}
          className="w-full rounded-lg border border-border px-2.5 py-1.5 text-xs text-foreground hover:bg-accent disabled:opacity-50"
        >
          {busy ? 'Connecting…' : 'Connect Google Calendar'}
        </button>
      )}
      {error && <p className="mt-1 text-[11px] text-destructive">{error}</p>}
    </div>
  )
}
