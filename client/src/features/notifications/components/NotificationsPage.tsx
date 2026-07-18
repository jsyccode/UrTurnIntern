import { useEffect, useMemo, useState } from 'react'
import { Bell, ExternalLink, Inbox, MailCheck, RefreshCw, ShieldCheck } from 'lucide-react'
import { useToast } from '@/components/toastContext'
import { STATUS_LABELS } from '@/features/applications/types'
import { useApplications } from '@/features/applications/hooks/useApplications'
import { useCalendarEvents } from '@/features/calendar/hooks/useCalendarEvents'
import { useGoogleCalendar } from '@/features/calendar/hooks/useGoogleCalendar'
import { checkInterviewConflicts } from '@/features/calendar/conflicts'
import { InterviewMovePrompt, OaMovePrompt } from '@/features/calendar/components/MoveSchedulingPrompts'
import type { CalendarEventStatus } from '@/features/calendar/types'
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
  acceptance: 'border-status-offer-badge bg-status-offer-soft text-status-offer',
  interview: 'border-status-interview-badge bg-status-interview-soft text-status-interview',
  oa: 'border-status-oa-badge bg-status-oa-soft text-status-oa',
  rejection: 'border-status-rejected-badge bg-status-rejected-soft text-status-rejected',
  recruiter_reply: 'border-status-wishlist-badge bg-status-wishlist-soft text-status-wishlist',
  other: 'border-status-ghosted-badge bg-status-ghosted-soft text-status-ghosted',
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
  const { applications, update } = useApplications(accessToken)
  const {
    events,
    create: createCalendarEvent,
    update: updateCalendarEvent,
    remove: removeCalendarEvent,
  } = useCalendarEvents(accessToken)
  // Scoped to this page — a separate connection-status read from wherever
  // CalendarPanel already runs, just so "Move card" can show the same
  // "Google connected" hint the kanban board's scheduling prompts show.
  const { status: googleCalendarStatus } = useGoogleCalendar(accessToken)
  const googleWillCheck = Boolean(googleCalendarStatus?.connected && !googleCalendarStatus?.expired)
  const [scanSummary, setScanSummary] = useState<string | null>(null)
  const [resolvingId, setResolvingId] = useState<string | null>(null)
  const [pendingInterviewNotification, setPendingInterviewNotification] = useState<EmailNotification | null>(
    null
  )
  const [pendingOaNotification, setPendingOaNotification] = useState<EmailNotification | null>(null)

  const pendingInterviewApp = pendingInterviewNotification
    ? applications.find((app) => app.id === pendingInterviewNotification.applicationId) ?? null
    : null
  const pendingOaApp = pendingOaNotification
    ? applications.find((app) => app.id === pendingOaNotification.applicationId) ?? null
    : null

  // All interview calendar_events for an application (normally one) — mirrors
  // KanbanBoard's `interviewEventsFor`, so cleanup of stray duplicates matches.
  function interviewEventsFor(appId: string) {
    return events.filter((e) => e.eventType === 'interview' && e.applicationId === appId)
  }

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
    // The stored gmailLink hardcodes account slot /u/0/, which only opens the
    // right mailbox if the connected Gmail happens to be the browser's FIRST
    // signed-in Google session. Override with `authuser=<email>` (the actual
    // connected address) so it opens the correct account regardless of slot.
    const link = status?.emailAddress
      ? `https://mail.google.com/mail/u/0/?authuser=${encodeURIComponent(status.emailAddress)}#all/${notification.gmailThreadId}`
      : notification.gmailLink
    window.open(link, '_blank', 'noopener,noreferrer')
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

  // "Move card" for an 'interview'/'oa' suggestion needs scheduling info the
  // suggestion itself doesn't carry — open the same prompt the kanban board's
  // drag-to-column flow uses instead of accepting straight away. 'offer' and
  // 'rejected' need no date, so they keep the direct-accept behavior.
  function handleMoveCard(notification: EmailNotification) {
    if (notification.suggestedStatus !== 'interview' && notification.suggestedStatus !== 'oa') {
      void handleResolveSuggestion(notification, 'accept')
      return
    }

    const app = applications.find((a) => a.id === notification.applicationId)
    if (!app) {
      // The matched application was deleted since the suggestion was made —
      // nothing to schedule against. Fall back to the direct accept, which
      // already tolerates the server's 410 for this case.
      void handleResolveSuggestion(notification, 'accept')
      return
    }

    if (notification.suggestedStatus === 'interview') {
      setPendingInterviewNotification(notification)
    } else {
      setPendingOaNotification(notification)
    }
  }

  // Mirrors KanbanBoard's `confirmInterviewMove`: write the calendar event
  // before the application update (avoids a refetch racing a duplicate-event
  // bug), then resolve the suggestion. No optimistic-UI rollback dance here —
  // this page never sets an optimistic status, so a plain try/catch + toast
  // is enough on failure.
  async function confirmInterviewMove(startsAt: string, endsAt: string | null, status: CalendarEventStatus) {
    const notification = pendingInterviewNotification
    const app = pendingInterviewApp
    if (!notification || !app) return

    try {
      const existingEvents = interviewEventsFor(app.id)
      const eventInput = {
        title: `Interview: ${app.company} — ${app.role}`,
        description: existingEvents[0]?.description ?? null,
        eventType: 'interview' as const,
        applicationId: app.id,
        startsAt,
        endsAt,
        allDay: false,
        status,
      }

      if (existingEvents.length > 0) {
        await updateCalendarEvent(existingEvents[0].id, eventInput)
        for (const dup of existingEvents.slice(1)) {
          await removeCalendarEvent(dup.id)
        }
      } else {
        await createCalendarEvent(eventInput)
      }

      await update(app.id, { status: 'interview', deadline: undefined })
      await resolveSuggestion(notification.id, 'accept')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to schedule interview', 'error')
    } finally {
      setPendingInterviewNotification(null)
    }
  }

  // Mirrors KanbanBoard's `confirmOaMove`.
  async function confirmOaMove(deadline: string) {
    const notification = pendingOaNotification
    const app = pendingOaApp
    if (!notification || !app) return

    try {
      if (app.status === 'interview') {
        for (const event of interviewEventsFor(app.id)) {
          await removeCalendarEvent(event.id)
        }
      }
      await update(app.id, { status: 'oa', deadline })
      await resolveSuggestion(notification.id, 'accept')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to set OA deadline', 'error')
    } finally {
      setPendingOaNotification(null)
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="border-b border-border bg-card">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent"
            >
              Back
            </button>
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-primary" />
              <span className="text-sm font-semibold">Notifications</span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground">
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/15 disabled:opacity-60"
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
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent disabled:opacity-60"
              >
                Disconnect
              </button>
            )}
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-5 py-5">
        <section className="mb-4 rounded-lg border border-border bg-card p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 text-status-offer" />
              <div>
                <div className="text-sm font-semibold">
                  {status?.connected
                    ? status.expired
                      ? 'Gmail needs reconnecting'
                      : `Gmail connected${status.emailAddress ? `: ${status.emailAddress}` : ''}`
                    : 'Connect Gmail to detect internship replies'}
                </div>
                <div className="mt-1 max-w-2xl text-xs leading-5 text-muted-foreground">
                  The app scans recent mail for application outcomes, then saves only matching
                  notifications with a link back to Gmail.
                </div>
              </div>
            </div>

            {!status?.configured ? (
              <span className="rounded-lg border border-status-oa-badge bg-status-oa-soft px-3 py-2 text-xs font-medium text-status-oa">
                Server Gmail credentials are not configured.
              </span>
            ) : !status.connected || status.expired ? (
              <button
                type="button"
                onClick={connect}
                disabled={busy}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
              >
                <Inbox className="h-3.5 w-3.5" />
                Connect Gmail
              </button>
            ) : null}
          </div>
          {scanSummary && <div className="mt-3 text-xs text-muted-foreground">Last scan: {scanSummary}</div>}
          {error && <div className="mt-3 text-xs font-medium text-destructive">{error}</div>}
        </section>

        <section className="rounded-lg border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Internship email replies
            </div>
            <div className="text-xs text-muted-foreground">{notifications.length} total</div>
          </div>

          {loading ? (
            <div className="px-4 py-10 text-center text-sm text-muted-foreground">Loading notifications...</div>
          ) : notifications.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <MailCheck className="mx-auto mb-3 h-8 w-8 text-muted-foreground/60" />
              <div className="text-sm font-medium text-foreground">No internship replies found yet</div>
              <div className="mt-1 text-xs text-muted-foreground">Connect Gmail and run a scan to start.</div>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {notifications.map((notification) => {
                // Title is "Company — Role" (the kind badge above already shows status);
                // falls back to the AI tldr (then raw subject) when the classifier
                // couldn't extract a company for this email.
                const titleParts = [notification.company, notification.role].filter(
                  (part): part is string => Boolean(part)
                )
                const title = notification.company ? titleParts.join(' — ') : notification.tldr || notification.subject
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
                    className={`block w-full cursor-pointer px-4 py-3 text-left hover:bg-accent ${
                      notification.readAt ? 'bg-card' : 'bg-primary/[0.06]'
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
                            <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                              New
                            </span>
                          )}
                          <span className="text-xs text-muted-foreground">{formatDate(notification.receivedAt)}</span>
                        </div>
                        <div className="truncate text-sm font-semibold text-foreground">{title}</div>
                        {notification.tldr && (
                          <div className="mt-0.5 text-xs text-muted-foreground">{notification.tldr}</div>
                        )}
                        <div className="mt-1 truncate text-xs text-muted-foreground">
                          {[notification.subject, notification.sender].filter(Boolean).join(' · ')}
                        </div>
                        {notification.snippet && (
                          <div className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">
                            {notification.snippet}
                          </div>
                        )}
                      </div>
                      <div className="inline-flex items-center gap-1 text-xs font-medium text-primary">
                        Open email
                        <ExternalLink className="h-3.5 w-3.5" />
                      </div>
                    </div>

                    {showSuggestion && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/25 bg-primary/[0.07] px-3 py-2 text-xs text-foreground"
                      >
                        <span>
                          Move {notification.company ?? 'this application'} to {suggestedStatusLabel}?
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={isResolving}
                            onClick={() => handleMoveCard(notification)}
                            className="rounded-md bg-primary px-2 py-1 text-[11px] font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60"
                          >
                            Move card
                          </button>
                          <button
                            type="button"
                            disabled={isResolving}
                            onClick={() => void handleResolveSuggestion(notification, 'dismiss')}
                            className="rounded-md border border-border bg-card px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-accent disabled:opacity-60"
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    )}
                    {notification.suggestionResolution === 'accepted' && suggestedStatusLabel && (
                      <div className="mt-2 text-xs font-medium text-status-offer">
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

      {pendingInterviewNotification && pendingInterviewApp && (
        <InterviewMovePrompt
          application={pendingInterviewApp}
          googleWillCheck={googleWillCheck}
          onCancel={() => setPendingInterviewNotification(null)}
          onConfirm={confirmInterviewMove}
          onCheckConflicts={(startsAt, endsAt) =>
            checkInterviewConflicts(accessToken, {
              startsAt,
              endsAt,
              excludeEventId: interviewEventsFor(pendingInterviewApp.id)[0]?.id ?? null,
            })
          }
        />
      )}

      {pendingOaNotification && pendingOaApp && (
        <OaMovePrompt
          application={pendingOaApp}
          onCancel={() => setPendingOaNotification(null)}
          onConfirm={confirmOaMove}
        />
      )}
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
