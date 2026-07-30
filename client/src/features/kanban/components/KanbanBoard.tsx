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
import { KanbanBoardSkeleton } from './KanbanBoardSkeleton'
import { AddApplicationForm, type AddApplicationSubmit } from '@/features/applications/components/AddApplicationForm'
import { ApplicationCard } from '@/features/applications/components/ApplicationCard'
import { useApplications } from '@/features/applications/hooks/useApplications'
import { ApplicationJobContextTab } from '@/features/applications/components/ApplicationJobContextTab'
import { ApplicationDocumentsSection } from '@/features/applications/components/ApplicationDocumentsSection'
import { uploadDocuments } from '@/features/applications/hooks/useDocuments'
import { analyzeJobContext } from '@/features/applications/hooks/useJobContext'
import { CalendarPanel } from '@/features/calendar/components/CalendarPanel'
import { InterviewMovePrompt, OaMovePrompt } from '@/features/calendar/components/MoveSchedulingPrompts'
import { useCalendarEvents } from '@/features/calendar/hooks/useCalendarEvents'
import { useGoogleCalendar } from '@/features/calendar/hooks/useGoogleCalendar'
import {
  checkInterviewConflicts,
  formatConflictRange,
  freeBusyNotice,
  type Conflict,
  type ConflictCheck,
} from '@/features/calendar/conflicts'
import type { CalendarEventStatus } from '@/features/calendar/types'
import { formatLocalDate, getAutomaticDeadline, isLocalDateBefore } from '@/features/applications/deadlineUtils'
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
import { RippleButton } from '@/components/ui/ripple-button'
import { Button } from '@/components/ui/button'
import { ThemeSwitcher } from '@/components/theme/ThemeSwitcher'
import { AppLogo } from '@/components/AppLogo'
import {
  APPLICATION_PLATFORMS,
  APPLICATION_STATUS_ORDER,
  formatApplicationStatus,
} from '@/features/applications/uiOptions'

// KanbanBoard: top-level authenticated UI that displays applications by
// status and exposes create/update/delete via `useApplications`.
// Important: it receives `accessToken` from `App.tsx` and passes it to
// `useApplications`, which in turn includes the token on API requests.
// This component mostly handles presentation and delegates data logic to
// the hook and services.

const STATUSES: ApplicationStatus[] = APPLICATION_STATUS_ORDER
const BOARD_STATUSES = STATUSES.filter((status) => status !== 'ghosted')
const PLATFORMS: Platform[] = APPLICATION_PLATFORMS
type SortBy = 'newest' | 'oldest' | 'company' | 'role'

interface Props {
  accessToken: string
  userEmail: string
  onLogout: () => void | Promise<void>
  onOpenAnalytics?: (applications: Application[]) => void
  onOpenResumes?: () => void
  onOpenJobFitTailoring?: () => void
  onOpenNotifications?: () => void
  notificationUnreadCount?: number
  onOpenInterviewPractice?: (applicationId: string) => void
}

export function KanbanBoard({
  accessToken,
  userEmail,
  onLogout,
  onOpenAnalytics,
  onOpenResumes,
  onOpenJobFitTailoring,
  onOpenNotifications,
  notificationUnreadCount = 0,
  onOpenInterviewPractice,
}: Props) {
  const boardScrollRef = useRef<HTMLDivElement>(null)
  const { applications, loading, error, refresh, create, update, remove, setResume } = useApplications(accessToken)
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
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null)
  // Derived (not a snapshot) so the open modal always reflects the latest `applications` state —
  // e.g. picking a résumé from the library updates `applications` via `setResume`, and the modal
  // needs to pick that up immediately rather than keep showing the value from when it was opened.
  const selectedApp = selectedAppId ? (applications.find((a) => a.id === selectedAppId) ?? null) : null
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<'all' | ApplicationStatus>('all')
  const [platformFilter, setPlatformFilter] = useState<'all' | Platform>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [showGhostedPanel, setShowGhostedPanel] = useState(false)
  const [showGhostedFilterMenu, setShowGhostedFilterMenu] = useState(false)
  const [ghostedStatusFilter, setGhostedStatusFilter] = useState<'all' | ApplicationStatus>('all')
  const [ghostedPlatformFilter, setGhostedPlatformFilter] = useState<'all' | Platform>('all')
  const [ghostedSortBy, setGhostedSortBy] = useState<SortBy>('newest')
  const [showCalendar, setShowCalendar] = useState(false)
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
  const [sortBy, setSortBy] = useState<SortBy>('newest')
  const [draggingAppId, setDraggingAppId] = useState<string | null>(null)
  const [dragOverStatus, setDragOverStatus] = useState<ApplicationStatus | null>(null)
  const [statusOverrides, setStatusOverrides] = useState<Record<string, ApplicationStatus>>({})
  const [pendingInterviewApp, setPendingInterviewApp] = useState<Application | null>(null)
  const [pendingOaApp, setPendingOaApp] = useState<Application | null>(null)
  // Conflict warning for interviews scheduled via the Add/Edit form (the drag
  // flow has its own in-modal warning). Holds the clashes + a resolver the dialog
  // calls with the user's choice ('confirmed' = schedule + push, 'proposed' = in-app only).
  const [interviewConflictPrompt, setInterviewConflictPrompt] = useState<{
    conflicts: Conflict[]
    googleChecked: boolean
    resolve: (decision: 'confirmed' | 'proposed' | 'back') => void
  } | null>(null)
  // Independent read of Google's connection status — CalendarPanel also reads this,
  // but it only mounts once the Calendar drawer is opened, so relying on it here
  // left the schedule pop-ups stuck showing "not connected" until the user opened
  // the drawer at least once. Fetching it directly keeps the hint accurate from
  // the start, matching NotificationsPage's same workaround.
  const { status: googleCalendarStatus } = useGoogleCalendar(accessToken)
  const googleWillCheck = Boolean(googleCalendarStatus?.connected && !googleCalendarStatus?.expired)
  const [showOverdueMoveModal, setShowOverdueMoveModal] = useState(false)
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
      [app.company, app.role, app.platform, app.industry]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(query)
    return matchesStatus && matchesPlatform && matchesSearch
  })

  const sortedApplications = [...visibleApplications].sort((a, b) => {
    if (sortBy === 'company') return a.company.localeCompare(b.company)
    if (sortBy === 'role') return a.role.localeCompare(b.role)
    return compareByDeadline(a, b, sortBy)
  })
  const visibleGhostedApplications = displayApplications.filter((app) => {
    const matchesGhostedColumn = app.status === 'ghosted'
    const matchesStatus = ghostedStatusFilter === 'all' || app.status === ghostedStatusFilter
    const matchesPlatform = ghostedPlatformFilter === 'all' || app.platform === ghostedPlatformFilter
    return matchesGhostedColumn && matchesStatus && matchesPlatform
  })
  const sortedGhostedApplications = [...visibleGhostedApplications].sort((a, b) => {
    if (ghostedSortBy === 'company') return a.company.localeCompare(b.company)
    if (ghostedSortBy === 'role') return a.role.localeCompare(b.role)
    return compareByDeadline(a, b, ghostedSortBy)
  })
  const draggingApp = draggingAppId
    ? displayApplications.find((application) => application.id === draggingAppId)
    : null
  const selectedInterviewEvent = selectedApp
    ? interviewEventsByApplication.get(selectedApp.id)
    : undefined
  const overdueApplications = [...displayApplications]
    .filter((app) => app.status !== 'ghosted' && Boolean(app.deadline) && isLocalDateBefore(app.deadline as string))
    .sort((a, b) => compareByDeadline(a, b, 'oldest'))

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
    setSelectedAppId(null)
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

      // Check interview conflicts BEFORE creating anything, so "Change date &
      // time" can return the user to the form with nothing half-created.
      let interviewStatus: 'confirmed' | 'proposed' = 'confirmed'
      if (appFields.status === 'interview' && interviewSchedule) {
        const decision = await resolveInterviewStatus(
          interviewSchedule.startsAt,
          interviewSchedule.endsAt ?? null,
          null
        )
        if (decision === 'back') return // leave the form open to edit the time
        interviewStatus = decision
      }

      const newApp = await create({
        ...appFields,
        notes: appFields.notes,
        jobDescription,
      })

      if (appFields.status === 'interview' && interviewSchedule) {
        try {
          await createCalendarEvent({
            title: `Interview: ${appFields.company} — ${appFields.role}`,
            description: interviewSchedule.description ?? null,
            eventType: 'interview',
            applicationId: newApp.id,
            startsAt: interviewSchedule.startsAt,
            endsAt: interviewSchedule.endsAt ?? null,
            allDay: false,
            status: interviewStatus,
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
      // Calendar writes happen BEFORE the application update so the deadline
      // change's refetch can't clobber a freshly-written interview event.
      if (normalizedApplicationData.status === 'interview' && interviewSchedule) {
        const existingEvents = interviewEventsFor(editingApp.id)
        const decision = await resolveInterviewStatus(
          interviewSchedule.startsAt,
          interviewSchedule.endsAt ?? null,
          existingEvents[0]?.id ?? null
        )
        if (decision === 'back') return // leave the edit form open to change the time
        const eventInput = {
          title: `Interview: ${normalizedApplicationData.company} — ${normalizedApplicationData.role}`,
          description: interviewSchedule.description ?? null,
          eventType: 'interview' as const,
          applicationId: editingApp.id,
          startsAt: interviewSchedule.startsAt,
          endsAt: interviewSchedule.endsAt ?? null,
          allDay: false,
          status: decision,
        }
        if (existingEvents.length > 0) {
          await updateCalendarEvent(existingEvents[0].id, eventInput)
          for (const dup of existingEvents.slice(1)) await removeCalendarEvent(dup.id)
        } else {
          await createCalendarEvent(eventInput)
        }
      } else if (
        editingApp.status === 'interview' &&
        normalizedApplicationData.status !== 'interview'
      ) {
        await removeInterviewEvents(editingApp.id)
      }
      await update(editingApp.id, normalizedApplicationData)
      setEditingApp(null)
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

  // All interview events for an application (normally one). Returned as an array
  // so callers can also clean up accidental duplicates, not just the first match.
  function interviewEventsFor(appId: string) {
    return calendarEvents.filter(
      (e) => e.eventType === 'interview' && e.applicationId === appId
    )
  }

  // Remove every interview event for an application (clears any stray duplicates).
  async function removeInterviewEvents(appId: string) {
    for (const event of interviewEventsFor(appId)) {
      await removeCalendarEvent(event.id)
    }
  }

  // Check a form-scheduled interview time for conflicts and decide its status.
  // Returns 'confirmed' (no clash, or the user chose to schedule anyway) or
  // 'proposed' (user chose to keep it in-app only). The check is advisory, so if
  // it fails we proceed as 'confirmed' rather than block scheduling.
  async function resolveInterviewStatus(
    startsAt: string,
    endsAt: string | null,
    excludeEventId: string | null
  ): Promise<'confirmed' | 'proposed' | 'back'> {
    let result: ConflictCheck
    try {
      result = await checkInterviewConflicts(accessToken, { startsAt, endsAt, excludeEventId })
    } catch {
      showToast("Couldn't check for conflicts — scheduling anyway.", 'info')
      return 'confirmed'
    }
    if (result.conflicts.length === 0) {
      const notice = freeBusyNotice(result.googleChecked)
      showToast(notice.message, notice.type)
      return 'confirmed'
    }
    return new Promise<'confirmed' | 'proposed' | 'back'>((resolve) => {
      setInterviewConflictPrompt({
        conflicts: result.conflicts,
        googleChecked: result.googleChecked,
        resolve: (decision) => {
          setInterviewConflictPrompt(null)
          resolve(decision)
        },
      })
    })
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
      setSelectedAppId(null)
      setStatusOverrides((prev) => ({ ...prev, [app.id]: nextStatus }))
      // Remove interview events BEFORE the status/deadline update. The deadline
      // change triggers a calendar refetch, so doing this first avoids a race
      // where the refetch resurrects the just-removed event.
      if (app.status === 'interview') await removeInterviewEvents(app.id)
      const automaticDeadline = getAutomaticDeadline(nextStatus)
      await update(app.id, {
        status: nextStatus,
        deadline: automaticDeadline,
      })
      clearStatusOverride(app.id)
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

  function openPracticeSession(applicationId: string) {
    if (onOpenInterviewPractice) {
      onOpenInterviewPractice(applicationId)
      return
    }

    const url = new URL(window.location.href)
    url.search = ''
    url.hash = ''
    url.searchParams.set('view', 'interviewPractice')
    url.searchParams.set('applicationId', applicationId)
    window.open(url.toString(), '_blank', 'noopener,noreferrer')
  }

  async function moveToGhosted(app: Application) {
    try {
      setSubmitError(null)
      setSelectedAppId(null)
      setStatusOverrides((prev) => ({ ...prev, [app.id]: 'ghosted' }))
      if (app.status === 'interview') await removeInterviewEvents(app.id)
      await update(app.id, { status: 'ghosted', deadline: undefined })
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

    setShowOverdueMoveModal(false)
  }

  async function moveOverdueToGhosted(appsToMove: Application[]) {
    if (appsToMove.length === 0) return

    const failedApps: string[] = []
    setSubmitError(null)
    setSelectedAppId(null)
    setStatusOverrides((prev) => {
      const next = { ...prev }
      appsToMove.forEach((app) => {
        next[app.id] = 'ghosted'
      })
      return next
    })

    for (const app of appsToMove) {
      try {
        await update(app.id, { status: 'ghosted', deadline: undefined })
        if (app.status === 'interview') {
          const existingEvent = interviewEventsByApplication.get(app.id)
          if (existingEvent) await removeCalendarEvent(existingEvent.id)
        }
        clearStatusOverride(app.id)
      } catch {
        failedApps.push(`${app.company} (${app.role})`)
        clearStatusOverride(app.id)
        try {
          await update(app.id, { status: app.status, deadline: app.deadline })
        } catch {
          // Keep the batch failure visible if rollback also fails.
        }
      }
    }

    if (failedApps.length > 0) {
      setSubmitError(`Failed to move: ${failedApps.join(', ')}`)
      throw new Error(`Failed to move ${failedApps.length} application${failedApps.length === 1 ? '' : 's'}`)
    }

    setShowOverdueMoveModal(false)
  }

  async function confirmInterviewMove(
    startsAt: string,
    endsAt: string | null,
    status: CalendarEventStatus
  ) {
    if (!pendingInterviewApp) return

    const app = pendingInterviewApp
    const existingEvents = interviewEventsFor(app.id)

    try {
      setSubmitError(null)
      setStatusOverrides((prev) => ({ ...prev, [app.id]: 'interview' }))

      const eventInput = {
        title: `Interview: ${app.company} — ${app.role}`,
        description: existingEvents[0]?.description ?? null,
        eventType: 'interview' as const,
        applicationId: app.id,
        startsAt,
        endsAt,
        allDay: false,
        // 'confirmed' pushes to Google on the next sync; 'proposed' (user chose
        // "keep in app only" on a conflict) stays in-app and is not pushed.
        status,
      }

      // Write the event BEFORE clearing the deadline. Clearing it triggers a
      // calendar refetch; doing the write first means the refetch sees the event
      // instead of dropping it and letting the next move create a duplicate.
      // Reuse one existing event and remove any accidental strays.
      if (existingEvents.length > 0) {
        await updateCalendarEvent(existingEvents[0].id, eventInput)
        for (const dup of existingEvents.slice(1)) {
          await removeCalendarEvent(dup.id)
        }
      } else {
        await createCalendarEvent(eventInput)
      }

      await update(app.id, { status: 'interview', deadline: undefined })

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
      // Remove interview events BEFORE setting the OA deadline (which triggers a
      // calendar refetch), so the refetch can't re-add the deleted event.
      if (app.status === 'interview') await removeInterviewEvents(app.id)
      await update(app.id, { status: 'oa', deadline })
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
      <header className="flex h-14 items-center justify-between border-b border-app-border bg-app-panel/90 px-4 shadow-[0_10px_35px_-28px_rgba(0,0,0,0.95)] backdrop-blur-xl sm:px-5">
        <div className="flex items-center gap-2">
          <AppLogo size={32} />
          <div>
            <span className="block text-sm font-semibold text-app-ink">UrTurnIntern</span>
            <span className="hidden text-[10px] text-app-faint sm:block">Your internship search workspace</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <ThemeSwitcher />
          <RippleButton
            type="button"
            aria-label="Add application"
            rippleColor="#bfdbfe"
            duration="550ms"
            onClick={() => {
              setAddPrefill(undefined)
              setSubmitError(null)
              setShowForm(true)
            }}
            className="h-auto gap-1.5 rounded-lg border border-app-accent-strong/20 bg-app-accent px-3 py-2 text-xs font-semibold text-white shadow-[0_10px_28px_-18px_rgba(var(--app-accent-rgb),0.8)] transition hover:bg-app-accent-strong"
          >
            <Plus size={14} />
            <span className="hidden sm:inline">Add application</span>
          </RippleButton>
          <div className="md:hidden">
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label="Open account menu"
                    className="h-auto w-auto flex items-center gap-2 rounded-lg border border-app-border px-2.5 py-1.5 text-xs text-app-muted hover:bg-app-bg"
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

      {overdueApplications.length > 0 && !showOverdueMoveModal && (
        <button
          type="button"
          onClick={() => setShowOverdueMoveModal(true)}
          className="fixed bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-lg border border-app-border bg-app-panel px-4 py-2 text-sm font-semibold text-app-danger shadow-lg hover:bg-app-bg"
        >
          Move overdue cards
        </button>
      )}

      {/* Add form overlay */}
      {showForm && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-40 p-4">
          <div>
            <AddApplicationForm
              key={addPrefill ? 'prefilled' : 'blank'}
              prefill={addPrefill}
              enableJobAndDocuments
              enableInterviewScheduling
              googleWillCheck={googleWillCheck}
              accessToken={accessToken}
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
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-40 p-4">
          <div>
            <AddApplicationForm
              key={editingApp.id}
              title="Edit application"
              submitLabel="Update application"
              prefill={editingApp}
              enableInterviewScheduling
              googleWillCheck={googleWillCheck}
              interviewEvent={interviewEventsByApplication.get(editingApp.id)}
              allowPastGhostedDeadline={editingApp.status === 'ghosted'}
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
          googleWillCheck={googleWillCheck}
          onCancel={() => setPendingInterviewApp(null)}
          onConfirm={confirmInterviewMove}
          onCheckConflicts={(startsAt, endsAt) =>
            checkInterviewConflicts(accessToken, {
              startsAt,
              endsAt,
              excludeEventId:
                interviewEventsByApplication.get(pendingInterviewApp.id)?.id ?? null,
            })
          }
        />
      )}

      {pendingOaApp && (
        <OaMovePrompt
          application={pendingOaApp}
          onCancel={() => setPendingOaApp(null)}
          onConfirm={confirmOaMove}
        />
      )}

      {interviewConflictPrompt && (
        <InterviewConflictDialog
          conflicts={interviewConflictPrompt.conflicts}
          googleChecked={interviewConflictPrompt.googleChecked}
          onResolve={interviewConflictPrompt.resolve}
        />
      )}

      {showOverdueMoveModal && (
        <OverdueMovePrompt
          applications={overdueApplications}
          onCancel={() => setShowOverdueMoveModal(false)}
          onConfirm={moveOverdueToGhosted}
        />
      )}

      <AnimatedModal open={Boolean(selectedApp)} onClose={closeApplicationDetails}>
        {selectedApp && (
          <>
            <div className="shrink-0 border-b border-app-border bg-linear-to-br from-app-panel via-app-panel to-app-soft px-6 pb-5 pt-6">
              <div className="mb-5 flex items-start justify-between gap-4 pr-10">
                <div>
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-app-faint">
                    Application details
                  </p>
                  <h2 className="text-xl font-semibold tracking-tight text-app-ink break-words">{selectedApp.role}</h2>
                  <p className="mt-1 text-sm text-app-muted break-words">{selectedApp.company}</p>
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
                      {formatLocalDate(selectedApp.deadline)}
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
                  resume={selectedApp.resume}
                  onSetResume={(resumeId) => setResume(selectedApp.id, resumeId)}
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
          onResolveReview={async (id) => {
            await updateCalendarEvent(id, { needsReview: false })
          }}
        />
      </AnimatedDrawer>

      <AnimatedDrawer
        open={showGhostedPanel}
        onClose={() => setShowGhostedPanel(false)}
        title="Ghosted applications"
        subtitle="Roles that stopped responding after follow-up"
      >
        <div className="mb-3 flex justify-end">
          <FilterSortMenu
            open={showGhostedFilterMenu}
            onOpenChange={setShowGhostedFilterMenu}
            onStatusFilterChange={setGhostedStatusFilter}
            platformFilter={ghostedPlatformFilter}
            onPlatformFilterChange={setGhostedPlatformFilter}
            sortBy={ghostedSortBy}
            onSortByChange={setGhostedSortBy}
          />
        </div>
        <div className="flex justify-center">
          <KanbanColumn
            status="ghosted"
            layout="grid"
            applications={sortedGhostedApplications}
            hasUnfilteredApplications={displayApplications.some(a => a.status === 'ghosted')}
            onCardClick={(app) => {
              setShowGhostedPanel(false)
              setSelectedAppId(app.id)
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
          userEmail={userEmail}
          onToggleCalendar={() => setShowCalendar((current) => !current)}
          onOpenAnalytics={() => {
            onOpenAnalytics?.(applications)
            void refresh()
          }}
          onOpenResumes={onOpenResumes}
          onOpenJobFitTailoring={onOpenJobFitTailoring}
          onOpenNotifications={onOpenNotifications}
          notificationUnreadCount={notificationUnreadCount}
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
            applications={applications}
            calendarEvents={calendarEvents}
            onSearchChange={setSearchQuery}
            onStatusChange={(status) => {
              setStatusFilter(status)
              if (status !== 'all') setMobileStatus(status)
            }}
            onPlatformChange={setPlatformFilter}
            onSortChange={setSortBy}
            onOpenApplication={(app) => setSelectedAppId(app.id)}
          />

          {((loading && applications.length > 0) || error || submitError || analyzingAppIds.length > 0) && (
            <div className="space-y-1 px-4 pt-3">
              {loading && applications.length > 0 && (
                <p className="text-xs text-app-muted">Loading applications…</p>
              )}
              {error && <p className="text-xs text-red-600">{error}</p>}
              {submitError && !showForm && !editingApp && <p className="text-xs text-red-600">{submitError}</p>}
              {analyzingAppIds.length > 0 && (
                <p className="flex items-center gap-2 text-xs text-app-accent">
                  <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-app-accent/25 border-t-app-accent" />
                  Analyzing job description…
                </p>
              )}
            </div>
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
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setAddPrefill({ status: 'wishlist' })
                    setSubmitError(null)
                    setShowForm(true)
                  }}
                  className="h-auto w-auto inline-flex shrink-0 items-center gap-2 rounded-xl bg-app-accent px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-app-accent-strong"
                >
                  <Plus size={15} aria-hidden="true" />
                  Add your first role
                </Button>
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
          {loading && applications.length === 0 ? (
            <KanbanBoardSkeleton statuses={BOARD_STATUSES} />
          ) : (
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
                      hasUnfilteredApplications={displayApplications.some(a => a.status === status)}
                      draggingApplicationId={draggingAppId}
                      dragOverStatus={dragOverStatus}
                      onCardClick={(app) => setSelectedAppId(app.id)}
                      onEdit={(app) => {
                        setSubmitError(null)
                        setSelectedAppId(null)
                        setEditingApp(app)
                      }}
                      onDelete={(app) => {
                        setSubmitError(null)
                        void handleDelete(app)
                      }}
                      onMoveToGhosted={(app) => void moveToGhosted(app)}
                      onStartPractice={(app) => openPracticeSession(app.id)}
                      interviewEventsByApplication={interviewEventsByApplication}
                    />
                  </div>
                ))}
              </div>
              <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' }}>
                {draggingApp ? (
                  <div className="w-52 cursor-grabbing rounded-xl shadow-2xl ring-2 ring-app-accent/30">
                    <ApplicationCard application={draggingApp} />
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
          )}
          </div>
        </main>
      </div>
    </div>
  )
}

function FilterSortMenu({
  open,
  onOpenChange,
  onStatusFilterChange,
  platformFilter,
  onPlatformFilterChange,
  sortBy,
  onSortByChange,
  align = 'right',
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onStatusFilterChange: (status: 'all' | ApplicationStatus) => void
  platformFilter: 'all' | Platform
  onPlatformFilterChange: (platform: 'all' | Platform) => void
  sortBy: SortBy
  onSortByChange: (sortBy: SortBy) => void
  align?: 'left' | 'right'
}) {
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return

    function handlePointerDown(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) {
        onOpenChange(false)
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [onOpenChange, open])

  return (
    <div ref={menuRef} className="relative">
      <Button
        type="button"
        variant="ghost"
        onClick={() => onOpenChange(!open)}
        className="h-auto w-auto rounded-lg border border-app-border px-3 py-1.5 text-xs font-medium text-app-muted hover:bg-app-bg"
      >
        Filter &amp; sort
      </Button>
      {open && (
        <div
          className={`absolute ${align === 'left' ? 'left-0' : 'right-0'} mt-2 w-72 rounded-xl border border-app-border bg-app-panel p-3 shadow-xl z-30`}
        >
          <div className="space-y-3 text-xs text-app-body">
            <label className="block">
              <span className="mb-1 block font-medium text-app-muted">Platform</span>
              <select
                value={platformFilter}
                onChange={(e) => onPlatformFilterChange(e.target.value as 'all' | Platform)}
                className="w-full rounded-lg border border-app-border bg-app-panel px-2.5 py-2 text-sm"
              >
                <option value="all">All platforms</option>
                {PLATFORMS.map((value) => (
                  <option key={value} value={value}>{value}</option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-1 block font-medium text-app-muted">Sort</span>
              <select
                value={sortBy}
                onChange={(e) => onSortByChange(e.target.value as SortBy)}
                className="w-full rounded-lg border border-app-border bg-app-panel px-2.5 py-2 text-sm"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="company">Company A-Z</option>
                <option value="role">Role A-Z</option>
              </select>
            </label>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                onStatusFilterChange('all')
                onPlatformFilterChange('all')
                onSortByChange('newest')
              }}
              className="text-xs text-gray-500 hover:text-gray-900"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="text-xs rounded-lg border border-gray-200 px-3 py-1.5 hover:bg-gray-50"
            >
              Done
            </button>
          </div>
        </div>
      )}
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
      <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        {BOARD_STATUSES.map((status) => {
          const count = applications.filter((application) => application.status === status).length
          const active = status === activeStatus

          return (
            <Button
              key={status}
              type="button"
              variant="ghost"
              onClick={() => onStatusChange(status)}
              className={`h-auto w-auto flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                active
                  ? 'border-app-accent/45 bg-app-accent/12 text-app-accent-strong shadow-[0_8px_24px_-16px_rgba(var(--app-accent-rgb),0.55)]'
                  : 'border-app-border/80 bg-app-panel/65 text-app-muted'
              }`}
              aria-pressed={active}
            >
              {statusLabel(status)}
              <span className={`min-w-5 rounded-full px-1.5 py-0.5 text-[10px] ${
                active ? 'bg-app-accent/15 text-app-accent-strong' : 'bg-app-deep/10 text-app-faint'
              }`}>
                {count}
              </span>
            </Button>
          )
        })}
      </div>
    </div>
  )
}

function OverdueMovePrompt({
  applications,
  onCancel,
  onConfirm,
}: {
  applications: Application[]
  onCancel: () => void
  onConfirm: (applications: Application[]) => Promise<void>
}) {
  // `applications` is a new array reference on every parent render, so we track the actual set of
  // ids (not the reference) to know when the overdue list itself changed vs. an unrelated re-render.
  const applicationIdsKey = applications.map((app) => app.id).join(',')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set(applications.map((app) => app.id)))
  const [syncedIdsKey, setSyncedIdsKey] = useState(applicationIdsKey)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const selectedApplications = applications.filter((app) => selectedIds.has(app.id))

  if (applicationIdsKey !== syncedIdsKey) {
    setSyncedIdsKey(applicationIdsKey)
    setSelectedIds(new Set(applications.map((app) => app.id)))
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (selectedApplications.length === 0) {
      setError('Select at least one overdue card to move.')
      return
    }

    setSaving(true)
    setError(null)
    try {
      await onConfirm(selectedApplications)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to move overdue cards')
    } finally {
      setSaving(false)
    }
  }

  function toggleApplication(applicationId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(applicationId)) {
        next.delete(applicationId)
      } else {
        next.add(applicationId)
      }
      return next
    })
  }

  function selectAll() {
    setSelectedIds(new Set(applications.map((app) => app.id)))
  }

  function clearAll() {
    setSelectedIds(new Set())
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 p-4">
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-app-border bg-app-panel shadow-xl"
      >
        <div className="border-b border-app-border p-5 pb-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-app-ink">Move overdue cards</h2>
              <p className="mt-1 text-sm text-app-muted">
                {applications.length} overdue {applications.length === 1 ? 'card' : 'cards'} found.
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              onClick={onCancel}
              disabled={saving}
              className="h-auto w-auto text-xs text-app-muted hover:text-app-ink disabled:opacity-50"
            >
              Close
            </Button>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3 text-xs">
            <span className="font-medium text-app-body">
              {selectedApplications.length} selected
            </span>
            <div className="flex gap-3">
              <button type="button" onClick={selectAll} className="text-app-accent hover:text-app-accent-strong">
                Select all
              </button>
              <button type="button" onClick={clearAll} className="text-app-muted hover:text-app-ink">
                Clear
              </button>
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          <div className="space-y-2">
            {applications.map((application) => (
              <label
                key={application.id}
                className="flex cursor-pointer items-start gap-3 rounded-lg border border-app-border bg-app-panel p-3 transition-colors hover:bg-app-bg"
              >
                <input
                  type="checkbox"
                  checked={selectedIds.has(application.id)}
                  onChange={() => toggleApplication(application.id)}
                  disabled={saving}
                  className="mt-1 h-4 w-4 rounded border-app-border text-app-danger focus:ring-app-danger"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-app-ink">
                    {application.role}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-app-muted">
                    {application.company} · {application.platform}
                  </span>
                </span>
                <span className="shrink-0 rounded-full bg-app-danger/10 px-2 py-1 text-xs font-medium text-app-danger">
                  {application.deadline ? formatLocalDate(application.deadline) : 'No date'}
                </span>
              </label>
            ))}
          </div>

          {error && <p className="mt-3 text-center text-xs text-app-danger">{error}</p>}
        </div>

        <div className="border-t border-app-border p-4">
          <div className="flex justify-center">
            <Button
              type="submit"
              variant="ghost"
              disabled={saving || selectedApplications.length === 0}
              className="h-auto w-auto rounded-lg bg-app-deep px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
            >
              {saving ? 'Moving…' : 'Move to ghosted'}
            </Button>
          </div>
        </div>
      </form>
    </div>
  )
}

// Conflict warning shown for interviews scheduled via the Add/Edit form. Both
// choices create the event (the application is already set to Interview); the
// only difference is whether it also pushes to Google.
function InterviewConflictDialog({
  conflicts,
  googleChecked,
  onResolve,
}: {
  conflicts: Conflict[]
  googleChecked: boolean
  onResolve: (decision: 'confirmed' | 'proposed' | 'back') => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
      <div className="w-full max-w-sm rounded-2xl border border-app-border bg-app-panel p-5 shadow-xl">
        <h2 className="text-base font-semibold text-app-warning">Time conflict</h2>
        <p className="mt-1 text-sm text-app-muted">
          This interview overlaps {conflicts.length} existing{' '}
          {conflicts.length === 1 ? 'event' : 'events'}
          {googleChecked ? ' (incl. your Google calendar)' : ''}:
        </p>

        <ul className="mt-3 max-h-40 space-y-1.5 overflow-y-auto">
          {conflicts.map((c, i) => (
            <li key={i} className="rounded-lg border border-amber-400/25 bg-amber-400/10 px-2.5 py-1.5">
              <p className="truncate text-xs font-medium text-app-ink">{c.title}</p>
              <p className="text-[11px] text-app-muted">{formatConflictRange(c.start, c.end)}</p>
            </li>
          ))}
        </ul>

        {!googleChecked && (
          <p className="mt-2 text-[11px] text-app-faint">
            Checked your in-app events only (Google Calendar not connected).
          </p>
        )}

        <div className="mt-5 flex flex-col gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => onResolve('confirmed')}
            className="h-auto w-auto rounded-lg bg-cyan-600 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-700"
          >
            Schedule anyway
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => onResolve('proposed')}
            className="h-auto w-auto rounded-lg border border-app-border px-3 py-2 text-xs font-medium text-app-body hover:bg-app-bg"
          >
            Keep in app only (don't add to Google)
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => onResolve('back')}
            className="h-auto w-auto rounded-lg px-3 py-2 text-xs font-medium text-app-muted hover:bg-app-bg"
          >
            Change date &amp; time
          </Button>
        </div>
      </div>
    </div>
  )
}

function statusLabel(status: ApplicationStatus) {
  return formatApplicationStatus(status)
}

function isPlatform(value: string | null | undefined): value is Platform {
  return PLATFORMS.includes(value as Platform)
}

function compareByDeadline(a: Application, b: Application, sortBy: SortBy) {
  const aDeadline = deadlineTime(a)
  const bDeadline = deadlineTime(b)

  if (aDeadline === null && bDeadline === null) {
    return a.company.localeCompare(b.company) || a.role.localeCompare(b.role)
  }
  if (aDeadline === null) return 1
  if (bDeadline === null) return -1

  return sortBy === 'oldest'
    ? aDeadline - bDeadline
    : bDeadline - aDeadline
}

function deadlineTime(application: Application) {
  return application.deadline ? new Date(application.deadline).getTime() : null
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
