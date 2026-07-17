import { useEffect, useMemo, useState } from 'react'
import { Bell, ExternalLink, Inbox, MailCheck, RefreshCw, ShieldCheck } from 'lucide-react'
import { useToast } from '@/components/toastContext'
import { STATUS_LABELS } from '@/features/applications/types'
import { useGoogleMail } from '../hooks/useGoogleMail'
import type { EmailNotification, EmailNotificationKind } from '../types'

type Props = {
  accessToken: string
  onBack: () => void
}

const KIND_LABELS: Record<EmailNotificationKind, string> = {
  acceptance: 'Acceptance',
  interview: 'Interview',
  oa: 'OA',
  rejection: 'Rejection',
  recruiter_reply: 'Recruiter',
  other: 'Other',
}

const KIND_STYLES: Record<EmailNotificationKind, string> = {
  acceptance: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  interview: 'border-blue-200 bg-blue-50 text-blue-700',
  oa: 'border-violet-200 bg-violet-50 text-violet-700',
  rejection: 'border-rose-200 bg-rose-50 text-rose-700',
  recruiter_reply: 'border-amber-200 bg-amber-50 text-amber-700',
  other: 'border-gray-200 bg-gray-50 text-gray-700',
}

export function NotificationsPage({ accessToken, onBack }: Props) {
  const { showToast } = useToast()
  const {
    status,
    notifications,
    loading,
    busy,
    error,
    refresh,
    connect,
    disconnect,
    scan,
    markRead,
    resolveSuggestion,
  } = useGoogleMail(accessToken)
  const [scanSummary, setScanSummary] = useState<string | null>(null)
  const [resolvingId, setResolvingId] = useState<string | null>(null)

  const unreadCount = useMemo(
    () => notifications.filter((notification) => !notification.readAt).length,
    [notifications]
  )

  useEffect(() => {
    const url = new URL(window.location.href)
    const gmailStatus = url.searchParams.get('gmail')
    if (!gmailStatus) return

    const messages: Record<string, { message: string; type: 'success' | 'info' | 'error' }> = {
      connected: { message: 'Gmail connected', type: 'success' },
      denied: { message: 'Gmail connection was cancelled.', type: 'info' },
      expired: { message: 'Gmail connection expired before finishing. Try again.', type: 'error' },
      norefresh: {
        message: "Couldn't get Gmail permission. Remove app access in Google, then reconnect.",
        type: 'error',
      },
      error: { message: "Couldn't connect Gmail. Please try again.", type: 'error' },
    }
    const toast = messages[gmailStatus] ?? messages.error
    showToast(toast.message, toast.type)
    url.searchParams.delete('gmail')
    window.history.replaceState({}, '', url)
    void refresh()
  }, [refresh, showToast])

  async function handleScan() {
    const result = await scan()
    if (!result) return
    const summary = `${result.created} new, ${result.scanned} scanned, ${result.skipped} skipped`
    setScanSummary(summary)
    showToast(`Gmail scan complete: ${summary}`, result.created > 0 ? 'success' : 'info')
  }

  async function handleOpen(notification: EmailNotification) {
    if (!notification.readAt) {
      await markRead(notification.id).catch(() => undefined)
    }
    window.open(notification.gmailLink, '_blank', 'noopener,noreferrer')
  }

  async function handleResolveSuggestion(notification: EmailNotification, action: 'accept' | 'dismiss') {
    setResolvingId(notification.id)
    try {
      await resolveSuggestion(notification.id, action)
      if (action === 'accept' && notification.suggestedStatus) {
        showToast(
          `Moved ${notification.company ?? 'application'} to ${STATUS_LABELS[notification.suggestedStatus]}`,
          'success'
        )
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : `Failed to ${action === 'accept' ? 'move' : 'dismiss'} suggestion`,
        'error'
      )
    } finally {
      setResolvingId(null)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <div className="border-b border-gray-100 bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50"
            >
              Back
            </button>
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-blue-600" />
              <span className="text-sm font-semibold">Notifications</span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                  {unreadCount}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {status?.configured && status.connected && (
              <button
                type="button"
                onClick={handleScan}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                Scan Gmail
              </button>
            )}
            {status?.configured && status.connected && (
              <button
                type="button"
                onClick={disconnect}
                disabled={busy}
                className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-60"
              >
                Disconnect
              </button>
            )}
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-5 py-5">
        <section className="mb-4 rounded-lg border border-gray-200 bg-white p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 text-emerald-600" />
              <div>
                <div className="text-sm font-semibold">
                  {status?.connected
                    ? status.expired
                      ? 'Gmail needs reconnecting'
                      : `Gmail connected${status.emailAddress ? `: ${status.emailAddress}` : ''}`
                    : 'Connect Gmail to detect internship replies'}
                </div>
                <div className="mt-1 max-w-2xl text-xs leading-5 text-gray-500">
                  The app scans recent mail for application outcomes, then saves only matching
                  notifications with a link back to Gmail.
                </div>
              </div>
            </div>

            {!status?.configured ? (
              <span className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-700">
                Server Gmail credentials are not configured.
              </span>
            ) : !status.connected || status.expired ? (
              <button
                type="button"
                onClick={connect}
                disabled={busy}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-gray-900 px-3 py-2 text-xs font-semibold text-white hover:bg-gray-800 disabled:opacity-60"
              >
                <Inbox className="h-3.5 w-3.5" />
                Connect Gmail
              </button>
            ) : null}
          </div>
          {scanSummary && <div className="mt-3 text-xs text-gray-500">Last scan: {scanSummary}</div>}
          {error && <div className="mt-3 text-xs font-medium text-rose-600">{error}</div>}
        </section>

        <section className="rounded-lg border border-gray-200 bg-white">
          <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Internship email replies
            </div>
            <div className="text-xs text-gray-500">{notifications.length} total</div>
          </div>

          {loading ? (
            <div className="px-4 py-10 text-center text-sm text-gray-500">Loading notifications...</div>
          ) : notifications.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <MailCheck className="mx-auto mb-3 h-8 w-8 text-gray-300" />
              <div className="text-sm font-medium text-gray-700">No internship replies found yet</div>
              <div className="mt-1 text-xs text-gray-500">Connect Gmail and run a scan to start.</div>
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {notifications.map((notification) => {
                // Title prefers the AI tldr; the subject only repeats below when it's
                // NOT already standing in as the title (i.e. a tldr exists and differs).
                const title = notification.tldr || notification.subject
                const showSubjectLine = Boolean(notification.tldr) && notification.subject !== title
                const suggestedStatusLabel = notification.suggestedStatus
                  ? STATUS_LABELS[notification.suggestedStatus]
                  : null
                const showSuggestion =
                  Boolean(notification.applicationId) && Boolean(suggestedStatusLabel) && !notification.suggestionResolution
                const isResolving = resolvingId === notification.id

                return (
                  <div
                    key={notification.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => void handleOpen(notification)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        void handleOpen(notification)
                      }
                    }}
                    className={`block w-full cursor-pointer px-4 py-3 text-left hover:bg-gray-50 ${
                      notification.readAt ? 'bg-white' : 'bg-blue-50/35'
                    }`}
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <div className="mb-1 flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                              KIND_STYLES[notification.kind]
                            }`}
                          >
                            {KIND_LABELS[notification.kind]}
                          </span>
                          {!notification.readAt && (
                            <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              New
                            </span>
                          )}
                          <span className="text-xs text-gray-500">{formatDate(notification.receivedAt)}</span>
                        </div>
                        <div className="truncate text-sm font-semibold text-gray-900">{title}</div>
                        {showSubjectLine && (
                          <div className="mt-0.5 truncate text-xs text-gray-500">{notification.subject}</div>
                        )}
                        <div className="mt-1 truncate text-xs text-gray-500">
                          {[notification.company, notification.role, notification.sender]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                        {notification.snippet && (
                          <div className="mt-1 line-clamp-2 text-xs leading-5 text-gray-500">
                            {notification.snippet}
                          </div>
                        )}
                        {notification.reason && (
                          <div className="mt-1 text-xs text-gray-400">{notification.reason}</div>
                        )}
                      </div>
                      <div className="inline-flex items-center gap-1 text-xs font-medium text-blue-700">
                        Open email
                        <ExternalLink className="h-3.5 w-3.5" />
                      </div>
                    </div>

                    {showSuggestion && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/60 px-3 py-2 text-xs text-blue-900"
                      >
                        <span>
                          Move {notification.company ?? 'this application'} to {suggestedStatusLabel}?
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={isResolving}
                            onClick={() => void handleResolveSuggestion(notification, 'accept')}
                            className="rounded-md bg-blue-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                          >
                            Move card
                          </button>
                          <button
                            type="button"
                            disabled={isResolving}
                            onClick={() => void handleResolveSuggestion(notification, 'dismiss')}
                            className="rounded-md border border-gray-200 bg-white px-2 py-1 text-[11px] font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-60"
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    )}
                    {notification.suggestionResolution === 'accepted' && suggestedStatusLabel && (
                      <div className="mt-2 text-xs font-medium text-emerald-700">
                        ✓ Card moved to {suggestedStatusLabel}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  )
}

function formatDate(value: string | null) {
  if (!value) return 'Unknown date'
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value))
}
