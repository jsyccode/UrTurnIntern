import type { GoogleStatus } from '../hooks/useGoogleCalendar'

interface Props {
  status: GoogleStatus | null
}

// Read-only Google connection status for the calendar sidebar. Renders
// nothing until the server reports Google is configured. There is no
// connect/disconnect/reconnect action here on purpose — the single entry
// point for all of that (one combined Gmail + Calendar grant) lives on the
// Notifications page, so this component only ever reports state.
export function GoogleConnect({ status }: Props) {
  if (!status || !status.configured) return null

  if (status.connected && status.expired) {
    return (
      <div className="px-1">
        <p className="text-[11px] text-app-warning">
          Google connection expired — reconnect from Notifications.
        </p>
      </div>
    )
  }

  return (
    <div className="px-1">
      {status.connected ? (
        status.unknown ? (
          <span className="flex items-center gap-1 text-[11px] text-app-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
            Google Calendar connected — couldn't verify just now, try again shortly
          </span>
        ) : (
          <span className="flex items-center gap-1 text-[11px] text-app-success">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Google Calendar connected
          </span>
        )
      ) : (
        <p className="text-[11px] text-app-faint">
          Connect Gmail from Notifications to enable Calendar sync too.
        </p>
      )}
    </div>
  )
}
