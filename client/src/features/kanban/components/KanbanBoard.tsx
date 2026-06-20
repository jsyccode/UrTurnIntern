import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type WheelEvent,
} from 'react'
import {
  BriefcaseBusiness,
  ChevronDown,
  LogOut,
  Plus,
  UserRound,
} from 'lucide-react'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import type { Application, ApplicationStatus, Platform } from '@/features/applications/types'
import { KanbanColumn } from './KanbanColumn'
import { AddApplicationForm, type AddApplicationSubmit } from '@/features/applications/components/AddApplicationForm'
import { ApplicationCard } from '@/features/applications/components/ApplicationCard'
import { useApplications } from '@/features/applications/hooks/useApplications'
import { ApplicationJobContextTab } from '@/features/applications/components/ApplicationJobContextTab'
import { ApplicationDocumentsSection } from '@/features/applications/components/ApplicationDocumentsSection'
import { uploadDocuments } from '@/features/applications/hooks/useDocuments'
import { analyzeJobContext } from '@/features/applications/hooks/useJobContext'
import { CalendarPanel } from '@/features/calendar/components/CalendarPanel'
import { useCalendarEvents } from '@/features/calendar/hooks/useCalendarEvents'
import { getAutomaticDeadline } from '@/features/applications/deadlineUtils'
import { TodayPanel } from './TodayPanel'
import { useToast } from '@/components/toastContext'
import { AnimatedModal } from '@/components/ui/animated-modal'
import { AnimatedTabs } from '@/components/ui/tabs'
import { AnimatedDrawer } from '@/components/ui/animated-drawer'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { BoardSidebar } from './BoardSidebar'
import { BoardToolbar } from './BoardToolbar'
import { BlurFade } from '@/components/ui/blur-fade'
import { RippleButton } from '@/components/ui/ripple-button'
import { OfferConfetti } from '@/components/ui/offer-confetti'
import { ThemeSwitcher } from '@/components/theme/ThemeSwitcher'
import { AppLogo } from '@/components/AppLogo'

// KanbanBoard: top-level authenticated UI that displays applications by
// status and exposes create/update/delete via `useApplications`.
// Important: it receives `accessToken` from `App.tsx` and passes it to
// `useApplications`, which in turn includes the token on API requests.
// This component mostly handles presentation and delegates data logic to
// the hook and services.

const STATUSES: ApplicationStatus[] = ['wishlist', 'applied', 'oa', 'interview', 'offer', 'rejected', 'ghosted']
const BOARD_STATUSES = STATUSES.filter((status) => status !== 'ghosted')
const PLATFORMS: Platform[] = ['LinkedIn', 'JobStreet', 'MyCareersFuture', 'Company Portal', 'Indeed', 'Other']
const TODAY = toLocalDateKey(new Date())

function formatDisplayDate(date: string) {
  return date.slice(0, 10)
}

interface Props {
  accessToken: string
  userEmail: string
  onLogout: () => void | Promise<void>
  onOpenAnalytics?: (applications: Application[]) => void
  onOpenResumes?: () => void
  onOpenAIBuilder?: () => void
}

export function KanbanBoard({
  accessToken,
  userEmail,
  onLogout,
  onOpenAnalytics,
  onOpenResumes,
  onOpenAIBuilder,
}: Props) {
  const boardScrollRef = useRef<HTMLDivElement>(null)
  const { applications, loading, error, refresh, create, update, remove } = useApplications(accessToken)
  const {
    events: calendarEvents,
    loading: calendarLoading,
    error: calendarError,
    refresh: refreshCalendarEvents,
    create: createCalendarEvent,
    update: updateCalendarEvent,
    remove: removeCalendarEvent,
  } = useCalendarEvents(accessToken)
  const { showToast } = useToast()
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  )
  const [addPrefill, setAddPrefill] = useState<AddApplicationPrefill | undefined>(
    () => getInitialAddPrefill()
  )
  const [showForm, setShowForm] = useState(() => Boolean(addPrefill))
  const [editingApp, setEditingApp] = useState<Application | null>(null)
  const [selectedApp, setSelectedApp] = useState<Application | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<'all' | ApplicationStatus>('all')
  const [platformFilter, setPlatformFilter] = useState<'all' | Platform>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [showGhostedPanel, setShowGhostedPanel] = useState(false)
  const [showCalendar, setShowCalendar] = useState(false)
  const [showToday, setShowToday] = useState(
    () => window.matchMedia('(min-width: 768px)').matches,
  )
  const [mobileStatus, setMobileStatus] = useState<ApplicationStatus>('wishlist')

  const handleBoardWheel = useCallback((event: WheelEvent<HTMLDivElement>) => {
    const board = boardScrollRef.current
    if (!board || board.scrollWidth <= board.clientWidth) return

    const horizontalDelta = event.shiftKey
      ? event.deltaY
      : Math.abs(event.deltaX) > Math.abs(event.deltaY)
        ? event.deltaX
        : 0

    if (horizontalDelta === 0) return

    event.preventDefault()
    board.scrollLeft += horizontalDelta
  }, [])

  async function handleBoardLogout() {
    await onLogout()
  }
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'company' | 'role'>('newest')
  const [draggingAppId, setDraggingAppId] = useState<string | null>(null)
  const [dragOverStatus, setDragOverStatus] = useState<ApplicationStatus | null>(null)
  const [statusOverrides, setStatusOverrides] = useState<Record<string, ApplicationStatus>>({})
  const [pendingInterviewApp, setPendingInterviewApp] = useState<Application | null>(null)
  const [pendingOaApp, setPendingOaApp] = useState<Application | null>(null)
  const [offerCelebration, setOfferCelebration] = useState<{ key: number; company: string } | null>(null)
  const celebrationSequence = useRef(0)
  const closeOfferCelebration = useCallback(() => setOfferCelebration(null), [])
  const celebrateOffer = useCallback((company: string) => {
    celebrationSequence.current += 1
    setOfferCelebration({ key: celebrationSequence.current, company })
  }, [])
  const interviewEventsByApplication = new Map(
    calendarEvents
      .filter((event) => event.eventType === 'interview' && event.applicationId)
      .map((event) => [event.applicationId as string, event])
  )

  const displayApplications = applications.map((app) => {
    const previewStatus = app.id === draggingAppId ? dragOverStatus : null
    const status = previewStatus ?? statusOverrides[app.id] ?? app.status
    return status === app.status ? app : { ...app, status }
  })

  const visibleApplications = displayApplications.filter((app) => {
    const matchesStatus = statusFilter === 'all' || app.status === statusFilter
    const matchesPlatform = platformFilter === 'all' || app.platform === platformFilter
    const query = searchQuery.trim().toLowerCase()
    const matchesSearch =
      query.length === 0 ||
      [app.company, app.role, app.platform, app.location, app.industry]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(query)
    return matchesStatus && matchesPlatform && matchesSearch
  })

  const sortedApplications = [...visibleApplications].sort((a, b) => {
    if (sortBy === 'company') return a.company.localeCompare(b.company)
    if (sortBy === 'role') return a.role.localeCompare(b.role)
    if (sortBy === 'oldest') return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  })
  const draggingApp = draggingAppId
    ? displayApplications.find((application) => application.id === draggingAppId)
    : null
  const selectedInterviewEvent = selectedApp
    ? interviewEventsByApplication.get(selectedApp.id)
    : undefined
  
  useEffect(() => {
    if (!addPrefill) return

    const url = new URL(window.location.href)
    const prefillParams = ['company', 'role', 'platform', 'url', 'deadline', 'jobDescription', 'notes']
    prefillParams.forEach(param => {
      url.searchParams.delete(param)
    })
    window.history.replaceState({}, '', url)
  }, [addPrefill])
  const [detailsTab, setDetailsTab] = useState<'overview' | 'jobContext'>('overview')
  const closeApplicationDetails = useCallback(() => {
    setSelectedApp(null)
    setDetailsTab('overview')
  }, [])
  // Applications whose JD is being analyzed in the background (post-create). When
  // one finishes we bump `jobContextReloadKey` so an open Job Context tab refetches.
  const [analyzingAppIds, setAnalyzingAppIds] = useState<string[]>([])
  const [jobContextReloadKey, setJobContextReloadKey] = useState(0)

  // Called by the AddApplicationForm. Creates the application first (so it is
  // never lost), then runs the optional post-create steps — uploading any
  // dropped documents and analyzing a pasted job description. Those steps are
  // non-blocking: if either fails, the application still exists and the user can
  // retry from the detail panel.
  async function handleAdd(data: AddApplicationSubmit) {
    try {
      setSubmitError(null)
      const { documents, jobDescription, interviewSchedule, ...appFields } = data
      const newApp = await create({
        ...appFields,
        notes: appFields.notes,
        jobDescription,
      })
      showToast(`${newApp.company} application added`, 'success')
      if (appFields.status === 'offer') {
        celebrateOffer(newApp.company)
      }

      if (appFields.status === 'interview' && interviewSchedule) {
        try {
          await createCalendarEvent({
            title: `Interview: ${appFields.company} — ${appFields.role}`,
            description: interviewSchedule.description ?? null,
            eventType: 'interview',
            applicationId: newApp.id,
            startsAt: interviewSchedule.startsAt,
            endsAt: null,
            allDay: false,
            status: 'confirmed',
          })
        } catch (err) {
          setSubmitError(
            `Application saved, but interview scheduling failed: ${
              err instanceof Error ? err.message : 'unknown error'
            }`
          )
        }
      }

      if (documents && documents.length > 0) {
        try {
          await uploadDocuments(newApp.id, documents, accessToken)
          await refresh()
        } catch (err) {
          setSubmitError(
            `Application saved, but document upload failed: ${
              err instanceof Error ? err.message : 'unknown error'
            }`
          )
        }
      }

      // Close the form right away — the JD analysis is a slow AI call, so it runs
      // in the BACKGROUND. The Job Context fills in when it's done; the user can
      // keep working and open it whenever.
      setShowForm(false)
      setAddPrefill(undefined)

      if (jobDescription && jobDescription.trim().length >= 50) {
        const jd = jobDescription
        setAnalyzingAppIds((prev) => [...prev, newApp.id])
        void analyzeJobContext(
          newApp.id,
          { sourceUrl: newApp.url || null, pastedJobDescription: jd },
          accessToken
        )
          .catch((err) => {
            setSubmitError(
              `Job analysis failed for ${newApp.company}: ${
                err instanceof Error ? err.message : 'unknown error'
              }`
            )
          })
          .finally(() => {
            setAnalyzingAppIds((prev) => prev.filter((id) => id !== newApp.id))
            // Bump so an open Job Context tab refetches the freshly-saved analysis.
            setJobContextReloadKey((k) => k + 1)
            void refresh()
          })
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to create')
    }
  }

  async function handleUpdate(data: AddApplicationSubmit) {
    if (!editingApp) return
    try {
      setSubmitError(null)
      const { interviewSchedule, ...applicationData } = data
      const automaticDeadline = getAutomaticDeadline(applicationData.status)
      const normalizedApplicationData = {
        ...applicationData,
        ...(applicationData.status !== editingApp.status && automaticDeadline
          ? { deadline: automaticDeadline }
          : {}),
        ...(
          applicationData.status !== editingApp.status &&
          !automaticDeadline &&
          applicationData.status !== 'oa'
          ? { deadline: undefined }
          : {}
        ),
      }
      await update(editingApp.id, normalizedApplicationData)

      if (normalizedApplicationData.status === 'interview' && interviewSchedule) {
        const existingEvent = interviewEventsByApplication.get(editingApp.id)
        const eventInput = {
          title: `Interview: ${normalizedApplicationData.company} — ${normalizedApplicationData.role}`,
          description: interviewSchedule.description ?? null,
          eventType: 'interview' as const,
          applicationId: editingApp.id,
          startsAt: interviewSchedule.startsAt,
          endsAt: null,
          allDay: false,
          status: 'confirmed' as const,
        }
        if (existingEvent) {
          await updateCalendarEvent(existingEvent.id, eventInput)
        } else {
          await createCalendarEvent(eventInput)
        }
      }
      if (editingApp.status === 'interview' && normalizedApplicationData.status !== 'interview') {
        const existingEvent = interviewEventsByApplication.get(editingApp.id)
        if (existingEvent) await removeCalendarEvent(existingEvent.id)
      }
      setEditingApp(null)
      showToast('Application updated', 'success')
      if (editingApp.status !== 'offer' && normalizedApplicationData.status === 'offer') {
        celebrateOffer(normalizedApplicationData.company)
      }
    } catch (err) {
      try {
        await update(editingApp.id, {
          status: editingApp.status,
          deadline: editingApp.deadline,
        })
      } catch {
        // Keep the original transition error visible if rollback also fails.
      }
      setSubmitError(err instanceof Error ? err.message : 'Failed to update')
    }
  }

  async function handleDelete(app: Application) {
    const confirmed = window.confirm(
      `Delete ${app.company}'s ${app.role} application?`
    )
    if (!confirmed) return

    try {
      setSubmitError(null)
      await remove(app.id)
      showToast('Application deleted', 'success')
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to delete')
    }
  }

  function handleDragStart(event: DragStartEvent) {
    const appId = String(event.active.id)
    const app = applications.find((application) => application.id === appId)
    setDraggingAppId(appId)
    setDragOverStatus(app?.status ?? null)
  }

  function handleDragOver(event: DragOverEvent) {
    const nextStatus = event.over?.id
    setDragOverStatus(isStatus(nextStatus) ? nextStatus : null)
  }

  async function handleDragEnd(event: DragEndEvent) {
    const appId = String(event.active.id)
    const nextStatus = event.over?.id
    setDraggingAppId(null)
    setDragOverStatus(null)
    if (!isStatus(nextStatus)) return

    const app = applications.find(application => application.id === appId)
    if (!app || app.status === nextStatus) return

    if (nextStatus === 'interview') {
      setPendingInterviewApp(app)
      return
    }

    if (nextStatus === 'oa') {
      setPendingOaApp(app)
      return
    }

    try {
      setSubmitError(null)
      setSelectedApp(null)
      setStatusOverrides((prev) => ({ ...prev, [app.id]: nextStatus }))
      const automaticDeadline = getAutomaticDeadline(nextStatus)
      await update(app.id, {
        status: nextStatus,
        deadline: automaticDeadline,
      })
      if (app.status === 'interview') {
        const existingEvent = interviewEventsByApplication.get(app.id)
        if (existingEvent) await removeCalendarEvent(existingEvent.id)
      }
      clearStatusOverride(app.id)
      showToast(`Moved to ${statusLabel(nextStatus)}`, 'success')
      if (nextStatus === 'offer') {
        celebrateOffer(app.company)
      }
    } catch (err) {
      clearStatusOverride(app.id)
      try {
        await update(app.id, { status: app.status, deadline: app.deadline })
      } catch {
        // Keep the original transition error visible if rollback also fails.
      }
      setSubmitError(err instanceof Error ? err.message : 'Failed to update status')
    }
  }

  async function moveToGhosted(app: Application) {
    try {
      setSubmitError(null)
      setSelectedApp(null)
      setStatusOverrides((prev) => ({ ...prev, [app.id]: 'ghosted' }))
      await update(app.id, { status: 'ghosted', deadline: undefined })
      if (app.status === 'interview') {
        const existingEvent = interviewEventsByApplication.get(app.id)
        if (existingEvent) await removeCalendarEvent(existingEvent.id)
      }
      clearStatusOverride(app.id)
    } catch (err) {
      clearStatusOverride(app.id)
      try {
        await update(app.id, { status: app.status, deadline: app.deadline })
      } catch {
        // Keep the original transition error visible if rollback also fails.
      }
      setSubmitError(err instanceof Error ? err.message : 'Failed to move application')
    }
  }

  async function confirmInterviewMove(startsAt: string) {
    if (!pendingInterviewApp) return

    const app = pendingInterviewApp
    const existingEvent = interviewEventsByApplication.get(app.id)

    try {
      setSubmitError(null)
      setStatusOverrides((prev) => ({ ...prev, [app.id]: 'interview' }))
      await update(app.id, { status: 'interview', deadline: undefined })

      const eventInput = {
        title: `Interview: ${app.company} — ${app.role}`,
        description: existingEvent?.description ?? null,
        eventType: 'interview' as const,
        applicationId: app.id,
        startsAt,
        endsAt: null,
        allDay: false,
        status: 'confirmed' as const,
      }

      if (existingEvent) {
        await updateCalendarEvent(existingEvent.id, eventInput)
      } else {
        await createCalendarEvent(eventInput)
      }

      clearStatusOverride(app.id)
      setPendingInterviewApp(null)
    } catch (err) {
      clearStatusOverride(app.id)
      try {
        await update(app.id, { status: app.status, deadline: app.deadline })
      } catch {
        // Keep the original scheduling error visible if rollback also fails.
      }
      throw err
    }
  }

  async function confirmOaMove(deadline: string) {
    if (!pendingOaApp) return

    const app = pendingOaApp
    try {
      setSubmitError(null)
      setStatusOverrides((prev) => ({ ...prev, [app.id]: 'oa' }))
      await update(app.id, { status: 'oa', deadline })
      if (app.status === 'interview') {
        const existingEvent = interviewEventsByApplication.get(app.id)
        if (existingEvent) await removeCalendarEvent(existingEvent.id)
      }
      clearStatusOverride(app.id)
      setPendingOaApp(null)
    } catch (err) {
      clearStatusOverride(app.id)
      try {
        await update(app.id, { status: app.status, deadline: app.deadline })
      } catch {
        // Keep the original transition error visible if rollback also fails.
      }
      throw err
    }
  }

  function handleDragCancel() {
    setDraggingAppId(null)
    setDragOverStatus(null)
  }

  function clearStatusOverride(appId: string) {
    setStatusOverrides((prev) => {
      const next = { ...prev }
      delete next[appId]
      return next
    })
  }

  return (
    <div className="h-screen app-page flex flex-col overflow-hidden">
      {offerCelebration && (
        <OfferConfetti
          key={offerCelebration.key}
          company={offerCelebration.company}
          onComplete={closeOfferCelebration}
        />
      )}

      <header className="flex h-14 items-center justify-between border-b border-app-border bg-app-panel/90 px-4 shadow-[0_10px_35px_-28px_rgba(0,0,0,0.95)] backdrop-blur-xl sm:px-5">
        <div className="flex items-center gap-2">
          <AppLogo size={32} />
          <div>
            <span className="block text-sm font-semibold text-app-ink">InternshipTracker</span>
            <span className="hidden text-[10px] text-app-faint sm:block">Your internship search workspace</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <ThemeSwitcher />
          <RippleButton
            type="button"
            aria-label="Add application"
            rippleColor="#a7f3d0"
            duration="550ms"
            onClick={() => {
              setAddPrefill(undefined)
              setSubmitError(null)
              setShowForm(true)
            }}
            className="h-auto gap-1.5 rounded-lg border border-emerald-200/15 bg-app-accent px-3 py-2 text-xs font-semibold text-white shadow-[0_10px_28px_-18px_rgba(16,185,129,0.8)] transition hover:bg-app-accent-strong"
          >
            <Plus size={14} />
            <span className="hidden sm:inline">Add application</span>
          </RippleButton>
          <div className="md:hidden">
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <button
                    type="button"
                    aria-label="Open account menu"
                    className="flex items-center gap-2 rounded-lg border border-app-border px-2.5 py-1.5 text-xs text-app-muted hover:bg-app-bg"
                  />
                }
              >
                <UserRound size={15} />
                <ChevronDown size={13} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 rounded-xl border border-app-border bg-app-panel p-1.5 shadow-xl">
                <DropdownMenuLabel className="truncate px-2.5 py-2 font-normal">{userEmail}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => void handleBoardLogout()}
                  className="gap-2 px-2.5 py-2 text-xs"
                >
                  <LogOut size={14} />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      {/* Add form overlay */}
      {showForm && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-10 p-4">
          <div>
            <AddApplicationForm
              key={addPrefill ? 'prefilled' : 'blank'}
              prefill={addPrefill}
              enableJobAndDocuments
              enableInterviewScheduling
              onSubmit={handleAdd}
              onCancel={() => {
                setShowForm(false)
                setAddPrefill(undefined)
                setSubmitError(null)
              }}
            />
            {submitError && (
              <p className="text-xs text-red-600 mt-2 text-center">{submitError}</p>
            )}
          </div>
        </div>
      )}

      {editingApp && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-10 p-4">
          <div>
            <AddApplicationForm
              key={editingApp.id}
              title="Edit application"
              submitLabel="Update application"
              prefill={editingApp}
              enableInterviewScheduling
              interviewEvent={interviewEventsByApplication.get(editingApp.id)}
              onSubmit={handleUpdate}
              onCancel={() => {
                setEditingApp(null)
                setSubmitError(null)
              }}
            />
            {submitError && (
              <p className="text-xs text-red-600 mt-2 text-center">{submitError}</p>
            )}
          </div>
        </div>
      )}

      {pendingInterviewApp && (
        <InterviewMovePrompt
          application={pendingInterviewApp}
          onCancel={() => setPendingInterviewApp(null)}
          onConfirm={confirmInterviewMove}
        />
      )}

      {pendingOaApp && (
        <OaMovePrompt
          application={pendingOaApp}
          onCancel={() => setPendingOaApp(null)}
          onConfirm={confirmOaMove}
        />
      )}

      <AnimatedModal open={Boolean(selectedApp)} onClose={closeApplicationDetails}>
        {selectedApp && (
          <>
            <div className="flex-shrink-0 border-b border-app-border bg-gradient-to-br from-app-panel via-app-panel to-app-soft px-6 pb-5 pt-6">
              <div className="mb-5 flex items-start justify-between gap-4 pr-10">
                <div>
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-app-faint">
                    Application details
                  </p>
                  <h2 className="text-xl font-semibold tracking-tight text-app-ink">{selectedApp.role}</h2>
                  <p className="mt-1 text-sm text-app-muted">{selectedApp.company}</p>
                </div>
              </div>

              <AnimatedTabs
                tabs={[
                  { label: 'Overview', value: 'overview' },
                  { label: 'Job Context', value: 'jobContext' },
                ]}
                value={detailsTab}
                onValueChange={setDetailsTab}
              />
            </div>

            <div className="overflow-y-auto p-6">
            {detailsTab === 'overview' ? (
              <div className="space-y-3 text-sm">
                <div className="flex justify-between gap-3 rounded-xl bg-app-bg px-3 py-2.5">
                  <span className="text-xs font-medium text-app-muted">Status</span>
                  <span className="text-right font-medium capitalize text-app-ink">{selectedApp.status}</span>
                </div>
                <div className="flex justify-between gap-3 rounded-xl bg-app-bg px-3 py-2.5">
                  <span className="text-xs font-medium text-app-muted">Platform</span>
                  <span className="text-right text-app-ink">{selectedApp.platform}</span>
                </div>
                {selectedApp.status !== 'interview' && selectedApp.deadline && (
                  <div className="flex justify-between gap-3 rounded-xl bg-app-bg px-3 py-2.5">
                    <span className="text-xs font-medium text-app-muted">Deadline</span>
                    <span className="text-right text-app-ink">
                      {formatDisplayDate(selectedApp.deadline)}
                    </span>
                  </div>
                )}
                {selectedApp.status === 'interview' && selectedInterviewEvent && (
                  <div className="flex justify-between gap-3 rounded-xl bg-app-bg px-3 py-2.5">
                    <span className="text-xs font-medium text-app-muted">Interview</span>
                    <span className="text-right text-app-ink">
                      {new Date(selectedInterviewEvent.startsAt).toLocaleString('en-SG', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                )}
                {selectedApp.url && (
                  <div className="flex justify-between gap-3 rounded-xl bg-app-bg px-3 py-2.5">
                    <span className="text-xs font-medium text-app-muted">Listing</span>
                    <span className="text-right text-app-ink">
                      <a
                        href={selectedApp.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-app-accent hover:underline break-all"
                      >
                        {selectedApp.url}
                      </a>
                    </span>
                  </div>
                )}
                {selectedApp.jobDescription && (
                  <div>
                    <p className="text-xs font-medium text-app-muted mb-1">Job description</p>
                    <p className="text-sm text-app-body whitespace-pre-wrap">{selectedApp.jobDescription}</p>
                  </div>
                )}
                {selectedApp.notes && selectedApp.notes !== selectedApp.jobDescription && (
                  <div>
                    <p className="text-xs font-medium text-app-muted mb-1">Notes</p>
                    <p className="text-sm text-app-body whitespace-pre-wrap">{selectedApp.notes}</p>
                  </div>
                )}
                <ApplicationDocumentsSection
                  applicationId={selectedApp.id}
                  accessToken={accessToken}
                  onDocumentsChanged={refresh}
                />
              </div>
            ) : (
              <ApplicationJobContextTab
                applicationId={selectedApp.id}
                accessToken={accessToken}
                pendingAnalysis={analyzingAppIds.includes(selectedApp.id)}
                reloadKey={jobContextReloadKey}
                initialSourceUrl={selectedApp.url}
                initialJobDescription={selectedApp.jobDescription ?? selectedApp.notes}
              />
            )}
            </div>
          </>
        )}
      </AnimatedModal>

      <AnimatedDrawer
        open={showCalendar}
        onClose={() => setShowCalendar(false)}
        title="Calendar"
        subtitle="Deadlines, interviews, and upcoming activity"
        modal={false}
      >
        <CalendarPanel
          accessToken={accessToken}
          applications={applications}
          events={calendarEvents}
          loading={calendarLoading}
          error={calendarError}
          onRemoveEvent={removeCalendarEvent}
          onRefreshEvents={refreshCalendarEvents}
        />
      </AnimatedDrawer>

      <AnimatedDrawer
        open={showGhostedPanel}
        onClose={() => setShowGhostedPanel(false)}
        title="Ghosted applications"
        subtitle="Roles that stopped responding after follow-up"
      >
        <div className="flex justify-center">
          <KanbanColumn
            status="ghosted"
            applications={sortedApplications.filter((app) => app.status === 'ghosted')}
            onCardClick={(app) => {
              setShowGhostedPanel(false)
              setSelectedApp(app)
            }}
            onEdit={(app) => {
              setShowGhostedPanel(false)
              setSubmitError(null)
              setEditingApp(app)
            }}
            onDelete={(app) => {
              setSubmitError(null)
              void handleDelete(app)
            }}
            interviewEventsByApplication={interviewEventsByApplication}
          />
        </div>
      </AnimatedDrawer>

      <div className="relative flex min-h-0 flex-1">
        <BoardSidebar
          calendarOpen={showCalendar}
          todayOpen={showToday}
          userEmail={userEmail}
          onToggleCalendar={() => setShowCalendar((current) => !current)}
          onToggleToday={() => setShowToday((current) => !current)}
          onOpenAnalytics={async () => {
            const latestApplications = await refresh()
            onOpenAnalytics?.(latestApplications.length > 0 ? latestApplications : applications)
          }}
          onOpenResumes={onOpenResumes}
          onOpenAIBuilder={onOpenAIBuilder}
          onOpenGhosted={() => setShowGhostedPanel(true)}
          onLogout={handleBoardLogout}
        />

        <main className="flex min-w-0 flex-1 flex-col">
          <BoardToolbar
            totalCount={applications.length}
            visibleCount={visibleApplications.length}
            submittedCount={applications.filter((application) => application.status !== 'wishlist').length}
            searchQuery={searchQuery}
            status={statusFilter}
            platform={platformFilter}
            sort={sortBy}
            onSearchChange={setSearchQuery}
            onStatusChange={(status) => {
              setStatusFilter(status)
              if (status !== 'all') setMobileStatus(status)
            }}
            onPlatformChange={setPlatformFilter}
            onSortChange={setSortBy}
          />

          {(loading || error || submitError || analyzingAppIds.length > 0) && (
            <div className="space-y-1 px-4 pt-3">
              {loading && <p className="text-xs text-app-muted">Loading applications…</p>}
              {error && <p className="text-xs text-red-600">{error}</p>}
              {submitError && !showForm && !editingApp && <p className="text-xs text-red-600">{submitError}</p>}
              {analyzingAppIds.length > 0 && (
                <p className="flex items-center gap-2 text-xs text-app-accent">
                  <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-emerald-200 border-t-app-accent" />
                  Analyzing job description…
                </p>
              )}
            </div>
          )}

          {showToday && (
            <BlurFade duration={0.28} direction="down">
              <div className="px-3 pt-3 sm:px-4 sm:pt-4">
                <TodayPanel
                  applications={applications}
                  events={calendarEvents}
                  onOpenApplication={setSelectedApp}
                />
              </div>
            </BlurFade>
          )}

          {!loading && applications.length === 0 && (
            <div className="hidden px-4 pt-4 md:block">
              <div className="flex items-center justify-between gap-6 rounded-2xl border border-app-border bg-app-panel px-5 py-4 shadow-[0_16px_40px_-34px_rgba(15,23,42,0.7)]">
                <div className="flex min-w-0 items-center gap-4">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-app-accent-soft text-app-accent-strong">
                    <BriefcaseBusiness size={20} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-app-ink">Start with one role you care about</p>
                    <p className="mt-1 text-xs leading-5 text-app-muted">
                      Add it to Wishlist now. You can attach the job description, documents, and deadlines as the application moves forward.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAddPrefill({ status: 'wishlist' })
                    setSubmitError(null)
                    setShowForm(true)
                  }}
                  className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-app-accent px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-app-accent-strong"
                >
                  <Plus size={15} aria-hidden="true" />
                  Add your first role
                </button>
              </div>
            </div>
          )}

          <MobileStageSwitcher
            applications={sortedApplications}
            activeStatus={mobileStatus}
            onStatusChange={setMobileStatus}
          />

          <div
            ref={boardScrollRef}
            onWheelCapture={handleBoardWheel}
            className="min-h-0 flex-1 overflow-x-auto overflow-y-hidden px-3 pb-24 pt-3 sm:p-4 md:pb-4"
          >
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDragEnd={handleDragEnd}
            onDragCancel={handleDragCancel}
          >
            <div className="flex h-full min-w-full items-stretch gap-4 md:min-w-max">
              {BOARD_STATUSES.map((status) => (
                <div
                  key={status}
                  className={`${status === mobileStatus ? 'flex' : 'hidden'} h-full min-h-0 min-w-0 flex-1 md:flex md:flex-none`}
                >
                  <KanbanColumn
                    status={status}
                    applications={sortedApplications.filter(a => a.status === status)}
                    draggingApplicationId={draggingAppId}
                    dragOverStatus={dragOverStatus}
                    onCardClick={(app) => setSelectedApp(app)}
                    onEdit={(app) => {
                      setSubmitError(null)
                      setSelectedApp(null)
                      setEditingApp(app)
                    }}
                    onDelete={(app) => {
                      setSubmitError(null)
                      void handleDelete(app)
                    }}
                    onMoveToGhosted={(app) => void moveToGhosted(app)}
                    interviewEventsByApplication={interviewEventsByApplication}
                  />
                </div>
              ))}
            </div>
            <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' }}>
              {draggingApp ? (
                <div className="w-52 cursor-grabbing rounded-xl shadow-2xl ring-2 ring-emerald-200">
                  <ApplicationCard
                    application={draggingApp}
                    documentCount={draggingApp.documentCount ?? 0}
                  />
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
          </div>
        </main>
      </div>
    </div>
  )
}

function MobileStageSwitcher({
  applications,
  activeStatus,
  onStatusChange,
}: {
  applications: Application[]
  activeStatus: ApplicationStatus
  onStatusChange: (status: ApplicationStatus) => void
}) {
  return (
    <div className="border-b border-app-border/70 bg-app-bg/55 px-3 py-2 backdrop-blur md:hidden">
      <div className="flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {BOARD_STATUSES.map((status) => {
          const count = applications.filter((application) => application.status === status).length
          const active = status === activeStatus

          return (
            <button
              key={status}
              type="button"
              onClick={() => onStatusChange(status)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                active
                  ? 'border-emerald-400/45 bg-emerald-400/12 text-app-success shadow-[0_8px_24px_-16px_rgba(52,211,153,0.55)]'
                  : 'border-app-border/80 bg-app-panel/65 text-app-muted'
              }`}
              aria-pressed={active}
            >
              {statusLabel(status)}
              <span className={`min-w-5 rounded-full px-1.5 py-0.5 text-[10px] ${
                active ? 'bg-emerald-400/15 text-app-success' : 'bg-app-deep/10 text-app-faint'
              }`}>
                {count}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function InterviewMovePrompt({
  application,
  onCancel,
  onConfirm,
}: {
  application: Application
  onCancel: () => void
  onConfirm: (startsAt: string) => Promise<void>
}) {
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!date || !time) {
      setError('Enter the interview date and start time.')
      return
    }
    if (date < TODAY) {
      setError('Interview date cannot be in the past.')
      return
    }

    setSaving(true)
    setError(null)
    try {
      await onConfirm(new Date(`${date}T${time}`).toISOString())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule interview')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/30 p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-2xl border border-app-border bg-app-panel p-5 shadow-xl"
      >
        <h2 className="text-base font-semibold">Schedule interview</h2>
        <p className="mt-1 text-sm text-app-muted">
          {application.company} · {application.role}
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <label>
            <span className="mb-1 block text-xs font-medium text-app-muted">Interview date</span>
            <input
              type="date"
              min={TODAY}
              value={date}
              onChange={(event) => setDate(event.target.value)}
              required
              autoFocus
              className="w-full rounded-lg border border-app-border px-3 py-2 text-sm"
            />
          </label>
          <label>
            <span className="mb-1 block text-xs font-medium text-app-muted">Start time</span>
            <input
              type="time"
              value={time}
              onChange={(event) => setTime(event.target.value)}
              required
              className="w-full rounded-lg border border-app-border px-3 py-2 text-sm"
            />
          </label>
        </div>

        {error && <p className="mt-3 text-xs text-red-600">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="rounded-lg border border-app-border px-3 py-2 text-xs font-medium text-app-muted hover:bg-app-bg disabled:opacity-50"
          >
            Cancel move
          </button>
          <button
            type="submit"
            disabled={saving || !date || !time}
            className="rounded-lg bg-cyan-600 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-700 disabled:opacity-50"
          >
            {saving ? 'Moving…' : 'Schedule & move'}
          </button>
        </div>
      </form>
    </div>
  )
}

function OaMovePrompt({
  application,
  onCancel,
  onConfirm,
}: {
  application: Application
  onCancel: () => void
  onConfirm: (deadline: string) => Promise<void>
}) {
  const [deadline, setDeadline] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!deadline) {
      setError('Enter the online assessment deadline.')
      return
    }
    if (deadline < TODAY) {
      setError('OA deadline cannot be in the past.')
      return
    }

    setSaving(true)
    setError(null)
    try {
      await onConfirm(deadline)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to set OA deadline')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/30 p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-2xl border border-app-border bg-app-panel p-5 shadow-xl"
      >
        <h2 className="text-base font-semibold">Set online assessment deadline</h2>
        <p className="mt-1 text-sm text-app-muted">
          {application.company} · {application.role}
        </p>

        <label className="mt-4 block">
          <span className="mb-1 block text-xs font-medium text-app-muted">OA deadline</span>
          <input
            type="date"
            min={TODAY}
            value={deadline}
            onChange={(event) => setDeadline(event.target.value)}
            required
            autoFocus
            className="w-full rounded-lg border border-app-border px-3 py-2 text-sm"
          />
        </label>

        {error && <p className="mt-3 text-xs text-red-600">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="rounded-lg border border-app-border px-3 py-2 text-xs font-medium text-app-muted hover:bg-app-bg disabled:opacity-50"
          >
            Cancel move
          </button>
          <button
            type="submit"
            disabled={saving || !deadline}
            className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
          >
            {saving ? 'Moving…' : 'Set deadline & move'}
          </button>
        </div>
      </form>
    </div>
  )
}

function statusLabel(status: ApplicationStatus) {
  if (status === 'oa') return 'OA'
  return status.charAt(0).toUpperCase() + status.slice(1)
}

function isPlatform(value: string | null | undefined): value is Platform {
  return PLATFORMS.includes(value as Platform)
}

function toLocalDateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function isStatus(value: unknown): value is ApplicationStatus {
  return STATUSES.includes(value as ApplicationStatus)
}

type AddApplicationPrefill = Partial<Application> & { jobDescription?: string }

function getInitialAddPrefill(): AddApplicationPrefill | undefined {
  const params = new URLSearchParams(window.location.search)
  const company = params.get('company')?.trim()
  const role = params.get('role')?.trim()
  const platformParam = params.get('platform')?.trim()
  const url = params.get('url')?.trim()
  const deadline = params.get('deadline')?.trim()
  const jobDescription = params.get('jobDescription')?.trim()
  const notes = params.get('notes')?.trim()

  if (!company && !role && !platformParam && !url && !deadline && !jobDescription && !notes) return undefined

  return {
    company: company ?? undefined,
    role: role ?? undefined,
    platform: isPlatform(platformParam) ? platformParam : undefined,
    url: url ?? undefined,
    deadline: isDateKey(deadline) ? deadline : undefined,
    notes: notes ?? undefined,
    jobDescription: jobDescription ?? undefined,
    status: 'wishlist',
  }
}

function isDateKey(value: string | null | undefined): value is string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value ?? '')
}
