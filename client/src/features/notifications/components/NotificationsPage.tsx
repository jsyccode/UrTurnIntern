import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ExternalLink, Inbox, MailCheck, RefreshCw, ShieldCheck } from 'lucide-react'
import { useToast } from '@/components/toastContext'
import { disconnectGoogleConnections, signInWithGoogle } from '@/lib/googleAuth'
import { APPLICATION_STATUS_LABELS as STATUS_LABELS } from '@/features/applications/uiOptions'
import { useApplications } from '@/features/applications/hooks/useApplications'
import { useCalendarEvents } from '@/features/calendar/hooks/useCalendarEvents'
import { useGoogleCalendar } from '@/features/calendar/hooks/useGoogleCalendar'
import { checkInterviewConflicts } from '@/features/calendar/conflicts'
import { InterviewMovePrompt, OaMovePrompt } from '@/features/calendar/components/MoveSchedulingPrompts'
import type { CalendarEventStatus } from '@/features/calendar/types'
import { useGoogleMail } from '../hooks/useGoogleMail'
import type { EmailNotification, EmailNotificationKind } from '../types'
import { Button } from '@/components/ui/button'
import { ThemeSwitcher } from '@/components/theme/ThemeSwitcher'
import { AppLogo } from '@/components/AppLogo'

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
  acceptance: 'border-emerald-400/30 bg-emerald-400/10 text-app-success',
  interview: 'border-cyan-400/30 bg-cyan-400/10 text-app-interview',
  oa: 'border-orange-400/30 bg-orange-400/10 text-app-assessment',
  rejection: 'border-rose-400/30 bg-rose-400/10 text-app-danger',
  recruiter_reply: 'border-amber-400/30 bg-amber-400/10 text-app-warning',
  other: 'border-app-border bg-app-soft text-app-muted',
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
    scan,
    markRead,
    markAllRead,
    resolveSuggestion,
  } = useGoogleMail(accessToken)
  const [googleConnectLoading, setGoogleConnectLoading] = useState(false)
  const [googleDisconnectLoading, setGoogleDisconnectLoading] = useState(false)

  // The single connect entry point for the whole app: the same combined
  // consent used at signup (Gmail + Calendar in one grant). Replaces the old
  // per-feature "Connect Gmail" flow — App.tsx's bootstrap listener already
  // fires generically on any session carrying a Google provider token, not
  // just fresh signups, so reconnecting here needs no separate backend path.
  async function handleConnectGoogle() {
    setGoogleConnectLoading(true)
    const { error: signInError } = await signInWithGoogle()
    if (signInError) {
      showToast(signInError, 'error')
      setGoogleConnectLoading(false)
    }
  }

  // The single disconnect entry point for the whole app: tears down BOTH
  // Gmail and Calendar together, since they were connected together too —
  // this is what the old Gmail-only disconnect button was missing (it left
  // Calendar connected behind the user's back).
  async function handleDisconnectGoogle() {
    setGoogleDisconnectLoading(true)
    try {
      await disconnectGoogleConnections(accessToken)
      await Promise.all([refresh(), refreshGoogleCalendarStatus()])
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to disconnect Google', 'error')
    } finally {
      setGoogleDisconnectLoading(false)
    }
  }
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
  const { status: googleCalendarStatus, refresh: refreshGoogleCalendarStatus } =
    useGoogleCalendar(accessToken)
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

  // Marks everything read the moment this page is actually viewed, once the
  // initial notifications fetch has resolved — this only persists read state
  // to the server (resets the sidebar badge for next time) and deliberately
  // does not touch local `notifications` state, so the "new" highlight below
  // stays visible for the rest of this viewing session.
  const markedAllReadRef = useRef(false)
  useEffect(() => {
    if (loading || markedAllReadRef.current) return
    markedAllReadRef.current = true
    void markAllRead().catch(() => undefined)
  }, [loading, markAllRead])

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
    <div className="min-h-screen app-page">
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-app-border bg-app-panel/90 px-5 backdrop-blur-xl">
        <div className="flex min-w-0 items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={onBack}
            className="h-8 w-8 grid shrink-0 place-items-center rounded-lg text-app-muted transition-colors hover:bg-app-soft hover:text-app-ink"
            aria-label="Back to board"
            title="Back to board"
          >
            <ArrowLeft size={16} />
          </Button>
          <AppLogo size={28} />
          <div className="min-w-0">
            <span className="flex items-center gap-1.5 truncate text-sm font-semibold text-app-ink">
              Notifications
              {unreadCount > 0 && (
                <span className="rounded-full bg-app-accent px-2 py-0.5 text-[11px] font-semibold text-white">
                  {unreadCount}
                </span>
              )}
            </span>
            <span className="hidden text-[10px] text-app-faint sm:block">Gmail application replies</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <ThemeSwitcher />
          {status?.configured && status.connected && (
            <Button
              type="button"
              variant="ghost"
              onClick={handleScan}
              disabled={busy}
              className="h-auto w-auto inline-flex items-center gap-1.5 rounded-lg border border-app-accent-strong/20 bg-app-accent-soft px-3 py-1.5 text-xs font-medium text-app-accent-strong hover:bg-app-accent-soft/70 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
              Scan Gmail
            </Button>
          )}
          {status?.configured && status.connected && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => void handleDisconnectGoogle()}
              disabled={googleDisconnectLoading}
              className="h-auto w-auto rounded-lg border border-app-border px-3 py-1.5 text-xs font-medium text-app-body hover:bg-app-bg disabled:opacity-60"
            >
              {googleDisconnectLoading ? 'Disconnecting…' : 'Disconnect'}
            </Button>
          )}
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-5 py-5">
        <section className="mb-4 rounded-2xl border border-app-border bg-app-panel p-4 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 text-app-success" />
              <div>
                <div className="text-sm font-semibold text-app-ink">
                  {status?.connected
                    ? status.expired
                      ? 'Gmail needs reconnecting'
                      : status.unknown
                        ? `Gmail connected${status.emailAddress ? `: ${status.emailAddress}` : ''} — couldn't verify just now, try again shortly`
                        : `Gmail connected${status.emailAddress ? `: ${status.emailAddress}` : ''}`
                    : 'Connect Gmail to detect internship replies'}
                </div>
                <div className="mt-1 max-w-2xl text-xs leading-5 text-app-muted">
                  The app scans recent mail for application outcomes, then saves only matching
                  notifications with a link back to Gmail.
                </div>
              </div>
            </div>

            {!status?.configured ? (
              <span className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs font-medium text-app-warning">
                Server Gmail credentials are not configured.
              </span>
            ) : !status.connected || status.expired ? (
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => void handleConnectGoogle()}
                  disabled={googleConnectLoading}
                  className="h-auto w-auto inline-flex items-center justify-center gap-1.5 rounded-lg bg-app-deep px-3 py-2 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
                >
                  <Inbox className="h-3.5 w-3.5" />
                  {googleConnectLoading ? 'Redirecting…' : 'Connect Gmail'}
                </Button>
                <span className="group relative inline-flex">
                  <span
                    tabIndex={0}
                    role="button"
                    aria-label="What connecting Gmail grants access to"
                    className="inline-flex h-5 w-5 cursor-help items-center justify-center rounded-full text-app-faint outline-none hover:text-app-muted focus-visible:ring-2 focus-visible:ring-app-accent/40"
                  >
                    <svg
                      aria-hidden
                      viewBox="0 0 24 24"
                      className="h-4 w-4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <circle cx="12" cy="12" r="10" />
                      <line x1="12" y1="11" x2="12" y2="16" />
                      <circle cx="12" cy="7.5" r="1.3" fill="currentColor" stroke="none" />
                    </svg>
                  </span>
                  <span
                    role="tooltip"
                    className="pointer-events-none absolute right-0 top-full z-20 mt-2 w-64 rounded-lg bg-app-deep px-3 py-2 text-[11px] font-normal leading-snug text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
                  >
                    One Google sign-in connects both: Gmail (to detect internship-related emails)
                    and Calendar (to sync deadlines and interviews). Only the access these features
                    need is requested.
                    <span aria-hidden className="absolute -top-1 right-5 h-2 w-2 rotate-45 bg-app-deep" />
                  </span>
                </span>
              </div>
            ) : null}
          </div>
          {scanSummary && <div className="mt-3 text-xs text-app-muted">Last scan: {scanSummary}</div>}
          {error && <div className="mt-3 text-xs font-medium text-app-danger">{error}</div>}
        </section>

        <section className="rounded-2xl border border-app-border bg-app-panel shadow-sm">
          <div className="flex items-center justify-between border-b border-app-border px-4 py-3">
            <div className="text-xs font-semibold uppercase tracking-wide text-app-muted">
              Internship email replies
            </div>
            <div className="text-xs text-app-muted">{notifications.length} total</div>
          </div>

          {loading ? (
            <div className="px-4 py-10 text-center text-sm text-app-muted">Loading notifications...</div>
          ) : notifications.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <MailCheck className="mx-auto mb-3 h-8 w-8 text-app-faint" />
              <div className="text-sm font-medium text-app-body">No internship replies found yet</div>
              <div className="mt-1 text-xs text-app-muted">Connect Gmail and run a scan to start.</div>
            </div>
          ) : (
            <div className="divide-y divide-app-border">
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
                    className={`block w-full cursor-pointer px-4 py-3 text-left transition-colors hover:bg-app-bg ${
                      notification.readAt ? '' : 'bg-app-accent-soft/40'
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
                            <span className="rounded-full bg-app-accent px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              New
                            </span>
                          )}
                          <span className="text-xs text-app-muted">{formatDate(notification.receivedAt)}</span>
                        </div>
                        <div className="truncate text-sm font-semibold text-app-ink">{title}</div>
                        {notification.tldr && (
                          <div className="mt-0.5 text-xs text-app-muted">{notification.tldr}</div>
                        )}
                        <div className="mt-1 truncate text-xs text-app-muted">
                          {[notification.subject, notification.sender].filter(Boolean).join(' · ')}
                        </div>
                        {notification.snippet && (
                          <div className="mt-1 line-clamp-2 text-xs leading-5 text-app-muted">
                            {notification.snippet}
                          </div>
                        )}
                      </div>
                      <div className="inline-flex items-center gap-1 text-xs font-medium text-app-accent">
                        Open email
                        <ExternalLink className="h-3.5 w-3.5" />
                      </div>
                    </div>

                    {showSuggestion && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-app-accent-strong/20 bg-app-accent-soft px-3 py-2 text-xs text-app-accent-strong"
                      >
                        <span>
                          Move {notification.company ?? 'this application'} to {suggestedStatusLabel}?
                        </span>
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            variant="ghost"
                            disabled={isResolving}
                            onClick={() => handleMoveCard(notification)}
                            className="h-auto w-auto rounded-md bg-app-accent px-2 py-1 text-[11px] font-semibold text-white hover:bg-app-accent-strong disabled:opacity-60"
                          >
                            Move card
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            disabled={isResolving}
                            onClick={() => void handleResolveSuggestion(notification, 'dismiss')}
                            className="h-auto w-auto rounded-md border border-app-border bg-app-panel px-2 py-1 text-[11px] font-medium text-app-body hover:bg-app-bg disabled:opacity-60"
                          >
                            Dismiss
                          </Button>
                        </div>
                      </div>
                    )}
                    {notification.suggestionResolution === 'accepted' && suggestedStatusLabel && (
                      <div className="mt-2 text-xs font-medium text-app-success">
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
