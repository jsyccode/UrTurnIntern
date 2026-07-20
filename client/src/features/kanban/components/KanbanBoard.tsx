import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react'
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
import { checkInterviewConflicts, type Conflict, type ConflictCheck } from '@/features/calendar/conflicts'
import type { CalendarEventStatus } from '@/features/calendar/types'
import { formatLocalDate, getAutomaticDeadline, isLocalDateBefore } from '@/features/applications/deadlineUtils'
import { useToast } from '@/components/toastContext'

// Toast text after an interview's conflict check, so the user can tell whether
// FreeBusy actually consulted their Google calendar (not just in-app events).
function freeBusyNotice(googleChecked: boolean): { message: string; type: 'success' | 'info' } {
  return googleChecked
    ? { message: 'No conflicts — checked your Google calendar ✓', type: 'success' }
    : { message: 'No conflicts — Google not connected, checked in-app events only', type: 'info' }
}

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
const GHOSTED_PANEL_MIN_WIDTH = 300
const GHOSTED_PANEL_MAX_WIDTH = 1100
type SortBy = 'newest' | 'oldest' | 'company' | 'role'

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
  onOpenInterviewPractice?: (applicationId: string) => void
}

export function KanbanBoard({
  accessToken,
  userEmail,
  onLogout,
  onOpenAnalytics,
  onOpenResumes,
  onOpenAIBuilder,
  onOpenInterviewPractice,
}: Props) {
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
  const filterMenuRef = useRef<HTMLDivElement | null>(null)
  const [addPrefill, setAddPrefill] = useState<AddApplicationPrefill | undefined>(
    () => getInitialAddPrefill()
  )
  const [showForm, setShowForm] = useState(() => Boolean(addPrefill))
  const [editingApp, setEditingApp] = useState<Application | null>(null)
  const [selectedApp, setSelectedApp] = useState<Application | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<'all' | ApplicationStatus>('all')
  const [platformFilter, setPlatformFilter] = useState<'all' | Platform>('all')
  const [showFilterMenu, setShowFilterMenu] = useState(false)
  const [showGhostedFilterMenu, setShowGhostedFilterMenu] = useState(false)
  const [showGhostedPanel, setShowGhostedPanel] = useState(false)
  const [ghostedPanelWidth, setGhostedPanelWidth] = useState(330)
  const [isResizingGhostedPanel, setIsResizingGhostedPanel] = useState(false)
  const [sortBy, setSortBy] = useState<SortBy>('newest')
  const [ghostedStatusFilter, setGhostedStatusFilter] = useState<'all' | ApplicationStatus>('all')
  const [ghostedPlatformFilter, setGhostedPlatformFilter] = useState<'all' | Platform>('all')
  const [ghostedSortBy, setGhostedSortBy] = useState<SortBy>('newest')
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
  // Whether scheduling will actually consult Google (reported up by CalendarPanel).
  // Drives the live "your Google calendar is/isn't included" hint on schedule pop-ups.
  const [googleWillCheck, setGoogleWillCheck] = useState(false)
  const [showOverdueMoveModal, setShowOverdueMoveModal] = useState(false)
  const ghostedResizeStartXRef = useRef(0)
  const ghostedResizeStartWidthRef = useRef(ghostedPanelWidth)
  const suppressGhostedBackdropClickRef = useRef(false)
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
    return matchesStatus && matchesPlatform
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
    if (!showFilterMenu) return

    function handlePointerDown(event: PointerEvent) {
      if (!filterMenuRef.current?.contains(event.target as Node)) {
        setShowFilterMenu(false)
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [showFilterMenu])

  useEffect(() => {
    if (!isResizingGhostedPanel) return

    const originalCursor = document.body.style.cursor
    const originalUserSelect = document.body.style.userSelect
    document.body.style.cursor = 'ew-resize'
    document.body.style.userSelect = 'none'

    function handlePointerMove(event: PointerEvent) {
      const maxWidth = Math.min(GHOSTED_PANEL_MAX_WIDTH, Math.max(GHOSTED_PANEL_MIN_WIDTH, window.innerWidth - 48))
      const nextWidth = ghostedResizeStartWidthRef.current + ghostedResizeStartXRef.current - event.clientX
      suppressGhostedBackdropClickRef.current = true
      setGhostedPanelWidth(clamp(nextWidth, GHOSTED_PANEL_MIN_WIDTH, maxWidth))
    }

    function handlePointerUp() {
      setIsResizingGhostedPanel(false)
    }

    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp, { once: true })
    window.addEventListener('pointercancel', handlePointerUp, { once: true })

    return () => {
      document.body.style.cursor = originalCursor
      document.body.style.userSelect = originalUserSelect
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      window.removeEventListener('pointercancel', handlePointerUp)
    }
  }, [isResizingGhostedPanel])
  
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
      setSelectedApp(null)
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
      setSelectedApp(null)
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
    setSelectedApp(null)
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

  function handleGhostedResizeStart(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault()
    event.stopPropagation()
    ghostedResizeStartXRef.current = event.clientX
    ghostedResizeStartWidthRef.current = ghostedPanelWidth
    suppressGhostedBackdropClickRef.current = false
    setIsResizingGhostedPanel(true)
  }

  function handleGhostedBackdropClick() {
    if (suppressGhostedBackdropClickRef.current) {
      suppressGhostedBackdropClickRef.current = false
      return
    }

    setShowGhostedPanel(false)
  }

  return (
    <div className="h-screen bg-gray-50 flex flex-col overflow-hidden">
      {/* Topbar */}
      <div className="bg-white border-b border-gray-100 px-5 h-12 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-emerald-500" />
          <span className="text-sm font-semibold">InternshipTracker</span>
        </div>
        <div className="flex items-center gap-3">
          <div ref={filterMenuRef} className="relative">
            <button
              onClick={() => setShowFilterMenu((prev) => !prev)}
              className="text-xs px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 font-medium shadow-sm hover:bg-blue-100 transition-colors"
            >
              ⚙️ Filter & Sort
            </button>
            {showFilterMenu && (
              <div className="absolute right-0 mt-2 w-72 rounded-xl border border-gray-200 bg-white p-3 shadow-lg z-20">
                <div className="space-y-3 text-xs text-gray-700">
                  <label className="block">
                    <span className="mb-1 block font-medium text-gray-500">Status</span>
                    <select
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value as 'all' | ApplicationStatus)}
                      className="w-full rounded-lg border border-gray-200 px-2.5 py-2 text-sm"
                    >
                      <option value="all">All statuses</option>
                      <option value="wishlist">Wishlist</option>
                      <option value="applied">Applied</option>
                      <option value="oa">OA</option>
                      <option value="interview">Interview</option>
                      <option value="offer">Offer</option>
                      <option value="rejected">Rejected</option>
                      <option value="ghosted">Ghosted</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="mb-1 block font-medium text-gray-500">Platform</span>
                    <select
                      value={platformFilter}
                      onChange={(e) => setPlatformFilter(e.target.value as 'all' | Platform)}
                      className="w-full rounded-lg border border-gray-200 px-2.5 py-2 text-sm"
                    >
                      <option value="all">All platforms</option>
                      <option value="LinkedIn">LinkedIn</option>
                      <option value="JobStreet">JobStreet</option>
                      <option value="MyCareersFuture">MyCareersFuture</option>
                      <option value="Company Portal">Company Portal</option>
                      <option value="Indeed">Indeed</option>
                      <option value="Other">Other</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="mb-1 block font-medium text-gray-500">Sort</span>
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'company' | 'role')}
                      className="w-full rounded-lg border border-gray-200 px-2.5 py-2 text-sm"
                    >
                      <option value="newest">Newest first</option>
                      <option value="oldest">Oldest first</option>
                      <option value="company">Company A–Z</option>
                      <option value="role">Role A–Z</option>
                    </select>
                  </label>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('all')
                      setPlatformFilter('all')
                      setSortBy('newest')
                    }}
                    className="text-xs text-gray-500 hover:text-gray-900"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowFilterMenu(false)}
                    className="text-xs rounded-lg border border-gray-200 px-3 py-1.5 hover:bg-gray-50"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
          
          <button
            type="button"
            onClick={() => setShowGhostedPanel((prev) => !prev)}
            className="fixed top-1/2 z-30 -translate-y-1/2 rounded-l-xl border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-gray-700 shadow-lg transition-transform duration-200 hover:bg-gray-50"
            aria-label={showGhostedPanel ? 'Close Ghosted panel' : 'Open Ghosted panel'}
            title={showGhostedPanel ? 'Close Ghosted panel' : 'Open Ghosted panel'}
            style={{
              right: showGhostedPanel ? `${ghostedPanelWidth - 1}px` : '4px',
              writingMode: 'vertical-lr',
              textOrientation: 'mixed',
            }}
          >
            {showGhostedPanel ? 'Close Ghosted' : 'Show Ghosted'}
          </button>
          <button
            onClick={async () => {
              const latestApplications = await refresh()
              onOpenAnalytics?.(latestApplications.length > 0 ? latestApplications : applications)
            }}
            className="text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
          >
            Analytics
          </button>
          <button
            onClick={() => onOpenResumes?.()}
            className="text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
          >
            Resumes
          </button>
          <button
            onClick={() => onOpenAIBuilder?.()}
            className="text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
          >
            Resume fit Analysis
          </button>
          <button
            onClick={() => {
              setAddPrefill(undefined)
              setSubmitError(null)
              setShowForm(true)
            }}
            className="flex items-center gap-1.5 text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
          >
            + Add application
          </button>
          {/* Show the current user's email for quick context. */}
          <span className="text-xs text-gray-500 hidden sm:inline">{userEmail}</span>
          <button
            onClick={() => onLogout()}
            className="text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors text-gray-600"
          >
            Sign out
          </button>
        </div>
      </div>

      {showGhostedPanel && (
        <div className="fixed inset-0 z-20 flex justify-end bg-black/10" onClick={handleGhostedBackdropClick}>
          <aside
            className="relative h-full max-w-[calc(100vw-3rem)] border-l border-gray-200 bg-white shadow-2xl p-5"
            style={{ width: ghostedPanelWidth }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize Ghosted panel"
              title="Drag to resize"
              onPointerDown={handleGhostedResizeStart}
              className={`absolute inset-y-0 left-0 z-10 w-3 -translate-x-1/2 cursor-ew-resize touch-none ${
                isResizingGhostedPanel ? 'bg-blue-200/50' : 'hover:bg-blue-100/70'
              }`}
            >
              <div className="mx-auto h-full w-px bg-gray-200" />
            </div>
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
            <div className="h-[calc(100vh-3rem)] overflow-y-auto pr-1">
              <KanbanColumn
                status="ghosted"
                layout="grid"
                applications={sortedGhostedApplications}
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
                onStartPractice={(app) => openPracticeSession(app.id)}
                interviewEventsByApplication={interviewEventsByApplication}
              />
            </div>
          </aside>
        </div>
      )}

      {overdueApplications.length > 0 && !showOverdueMoveModal && (
        <button
          type="button"
          onClick={() => setShowOverdueMoveModal(true)}
          className="fixed bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-lg border border-red-200 bg-white px-4 py-2 text-sm font-semibold text-red-700 shadow-lg hover:bg-red-50"
        >
          Move overdued cards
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

      {selectedApp && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-40 p-4">
          <div className="bg-white border border-gray-100 rounded-2xl max-w-md w-full max-h-[90vh] flex flex-col">
            <div className="p-5 pb-0 flex-shrink-0">
              <div className="flex items-start justify-between gap-4 mb-3">
                <div>
                  <h2 className="text-base font-semibold">{selectedApp.role}</h2>
                  <p className="text-sm text-gray-500">{selectedApp.company}</p>
                </div>
                <button
                  type="button"
                  onClick={() => { setSelectedApp(null); setDetailsTab('overview') }}
                  className="text-xs text-gray-500 hover:text-gray-900"
                >
                  Close
                </button>
              </div>

              <div className="flex gap-4 border-b border-gray-100">
                <button
                  onClick={() => setDetailsTab('overview')}
                  className={`pb-2 text-sm ${detailsTab === 'overview' ? 'border-b-2 border-blue-600 font-medium' : 'text-gray-500'}`}
                >
                  Overview
                </button>
                <button
                  onClick={() => setDetailsTab('jobContext')}
                  className={`pb-2 text-sm ${detailsTab === 'jobContext' ? 'border-b-2 border-blue-600 font-medium' : 'text-gray-500'}`}
                >
                  Job Context
                </button>
              </div>
            </div>

            <div className="p-5 pt-4 overflow-y-auto">
            {detailsTab === 'overview' ? (
              <div className="space-y-2 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="text-xs font-medium text-gray-500">Status</span>
                  <span className="text-right text-gray-800">{selectedApp.status}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-xs font-medium text-gray-500">Platform</span>
                  <span className="text-right text-gray-800">{selectedApp.platform}</span>
                </div>
                {selectedApp.status !== 'interview' && selectedApp.deadline && (
                  <div className="flex justify-between gap-3">
                    <span className="text-xs font-medium text-gray-500">Deadline</span>
                    <span className="text-right text-gray-800">
                      {formatDisplayDate(selectedApp.deadline)}
                    </span>
                  </div>
                )}
                {selectedApp.status === 'interview' && selectedInterviewEvent && (
                  <div className="flex justify-between gap-3">
                    <span className="text-xs font-medium text-gray-500">Interview</span>
                    <span className="text-right text-gray-800">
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
                  <div className="flex justify-between gap-3">
                    <span className="text-xs font-medium text-gray-500">Listing</span>
                    <span className="text-right text-gray-800">
                      <a
                        href={selectedApp.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-blue-600 hover:underline break-all"
                      >
                        {selectedApp.url}
                      </a>
                    </span>
                  </div>
                )}
                {selectedApp.jobDescription && (
                  <div>
                    <p className="text-xs font-medium text-gray-500 mb-1">Job description</p>
                    <p className="text-sm text-gray-700 whitespace-pre-wrap">{selectedApp.jobDescription}</p>
                  </div>
                )}
                {selectedApp.notes && selectedApp.notes !== selectedApp.jobDescription && (
                  <div>
                    <p className="text-xs font-medium text-gray-500 mb-1">Notes</p>
                    <p className="text-sm text-gray-700 whitespace-pre-wrap">{selectedApp.notes}</p>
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
          </div>
        </div>
      )}

      {/* Status banner */}
      {loading && (
        <div className="px-5 py-2 text-xs text-gray-500">Loading applications…</div>
      )}
      {error && (
        <div className="px-5 py-2 text-xs text-red-600">{error}</div>
      )}
      {/* Surfaces post-create partial failures (the form has already closed). */}
      {submitError && !showForm && !editingApp && (
        <div className="px-5 py-2 text-xs text-red-600">{submitError}</div>
      )}
      {/* Background JD analysis indicator (non-blocking). */}
      {analyzingAppIds.length > 0 && (
        <div className="px-5 py-2 text-xs text-blue-600 flex items-center gap-2">
          <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" />
          Analyzing job description in the background — it'll appear under Job Context when ready.
        </div>
      )}
      {/* Body: leftmost calendar sidebar + board */}
      <div className="flex-1 min-h-0 flex">
        {/* Calendar sidebar — quick reference without leaving the board. */}
        <aside className="w-80 shrink-0 border-r border-gray-100 overflow-y-auto p-3">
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
            onGoogleConnectedChange={setGoogleWillCheck}
          />
        </aside>
        {/* Board */}
        <div className="flex-1 min-h-0 overflow-x-auto overflow-y-hidden p-4">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDragEnd={handleDragEnd}
            onDragCancel={handleDragCancel}
          >
            <div className="flex gap-3 min-w-max h-full items-start">
              {BOARD_STATUSES.map(status => (
                <KanbanColumn
                  key={status}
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
                  onStartPractice={(app) => openPracticeSession(app.id)}
                  interviewEventsByApplication={interviewEventsByApplication}
                />
              ))}
            </div>
            <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' }}>
              {draggingApp ? (
                <div className="w-52 cursor-grabbing rounded-xl shadow-2xl ring-2 ring-blue-200">
                  <ApplicationCard
                    application={draggingApp}
                    documentCount={draggingApp.documentCount ?? 0}
                  />
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        </div>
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
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        className="text-xs px-3 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 font-medium shadow-sm hover:bg-blue-100 transition-colors"
      >
        ⚙️ Filter & Sort
      </button>
      {open && (
        <div
          className={`absolute ${align === 'left' ? 'left-0' : 'right-0'} mt-2 w-72 rounded-xl border border-gray-200 bg-white p-3 shadow-lg z-30`}
        >
          <div className="space-y-3 text-xs text-gray-700">
            
            <label className="block">
              <span className="mb-1 block font-medium text-gray-500">Platform</span>
              <select
                value={platformFilter}
                onChange={(e) => onPlatformFilterChange(e.target.value as 'all' | Platform)}
                className="w-full rounded-lg border border-gray-200 px-2.5 py-2 text-sm"
              >
                <option value="all">All platforms</option>
                <option value="LinkedIn">LinkedIn</option>
                <option value="JobStreet">JobStreet</option>
                <option value="MyCareersFuture">MyCareersFuture</option>
                <option value="Company Portal">Company Portal</option>
                <option value="Indeed">Indeed</option>
                <option value="Other">Other</option>
              </select>
            </label>

            <label className="block">
              <span className="mb-1 block font-medium text-gray-500">Sort</span>
              <select
                value={sortBy}
                onChange={(e) => onSortByChange(e.target.value as SortBy)}
                className="w-full rounded-lg border border-gray-200 px-2.5 py-2 text-sm"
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

// Format a conflicting busy block for display, e.g. "3 Jul, 2:00 pm – 3:00 pm".
function formatConflictRange(startIso: string, endIso: string): string {
  const start = new Date(startIso)
  const timeOpts = { hour: 'numeric', minute: '2-digit' } as const
  const day = start.toLocaleDateString('en-SG', { day: 'numeric', month: 'short' })
  const from = start.toLocaleTimeString('en-SG', timeOpts)
  const to = new Date(endIso).toLocaleTimeString('en-SG', timeOpts)
  return `${day}, ${from} – ${to}`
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
        className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-gray-100 bg-white shadow-xl"
      >
        <div className="border-b border-gray-100 p-5 pb-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold">Move overdued cards</h2>
              <p className="mt-1 text-sm text-gray-500">
                {applications.length} overdue {applications.length === 1 ? 'card' : 'cards'} found.
              </p>
            </div>
            <button
              type="button"
              onClick={onCancel}
              disabled={saving}
              className="text-xs text-gray-500 hover:text-gray-900 disabled:opacity-50"
            >
              Close
            </button>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3 text-xs">
            <span className="font-medium text-gray-600">
              {selectedApplications.length} selected
            </span>
            <div className="flex gap-3">
              <button type="button" onClick={selectAll} className="text-blue-600 hover:text-blue-800">
                Select all
              </button>
              <button type="button" onClick={clearAll} className="text-gray-500 hover:text-gray-900">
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
                className="flex cursor-pointer items-start gap-3 rounded-lg border border-gray-200 bg-white p-3 transition-colors hover:bg-gray-50"
              >
                <input
                  type="checkbox"
                  checked={selectedIds.has(application.id)}
                  onChange={() => toggleApplication(application.id)}
                  disabled={saving}
                  className="mt-1 h-4 w-4 rounded border-gray-300 text-red-600 focus:ring-red-500"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-gray-900">
                    {application.role}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-gray-500">
                    {application.company} · {application.platform}
                  </span>
                </span>
                <span className="shrink-0 rounded-full bg-red-50 px-2 py-1 text-xs font-medium text-red-700">
                  {application.deadline ? formatLocalDate(application.deadline) : 'No date'}
                </span>
              </label>
            ))}
          </div>

          {error && <p className="mt-3 text-center text-xs text-red-600">{error}</p>}
        </div>

        <div className="border-t border-gray-100 p-4">
          <div className="flex justify-center">
            <button
              type="submit"
              disabled={saving || selectedApplications.length === 0}
              className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
            >
              {saving ? 'Moving...' : 'Move to ghosted'}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}

function InterviewMovePrompt({
  application,
  googleWillCheck,
  onCancel,
  onConfirm,
  onCheckConflicts,
}: {
  application: Application
  googleWillCheck: boolean
  onCancel: () => void
  onConfirm: (startsAt: string, endsAt: string | null, status: CalendarEventStatus) => Promise<void>
  onCheckConflicts: (startsAt: string, endsAt: string | null) => Promise<ConflictCheck>
}) {
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const [saving, setSaving] = useState(false)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 'form' = pick a time; 'conflicts' = clashes found, choose how to proceed.
  const [phase, setPhase] = useState<'form' | 'conflicts'>('form')
  const [conflicts, setConflicts] = useState<Conflict[]>([])
  const [googleChecked, setGoogleChecked] = useState(false)
  const [pendingStartsAt, setPendingStartsAt] = useState('')
  const [pendingEndsAt, setPendingEndsAt] = useState<string | null>(null)
  const { showToast } = useToast()

  // Write the event, then close (parent unmounts this on success). Errors keep
  // the modal open so they stay visible.
  async function commit(startsAt: string, endsAt: string | null, status: CalendarEventStatus) {
    setSaving(true)
    setError(null)
    try {
      await onConfirm(startsAt, endsAt, status)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule interview')
      setSaving(false)
    }
  }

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
    if (endTime && endTime <= time) {
      setError('End time must be after the start time.')
      return
    }

    const startsAt = new Date(`${date}T${time}`).toISOString()
    // Optional: if left blank the server defaults to a 1-hour event.
    const endsAt = endTime ? new Date(`${date}T${endTime}`).toISOString() : null
    setError(null)
    setChecking(true)
    try {
      const result = await onCheckConflicts(startsAt, endsAt)
      if (result.conflicts.length > 0) {
        setConflicts(result.conflicts)
        setGoogleChecked(result.googleChecked)
        setPendingStartsAt(startsAt)
        setPendingEndsAt(endsAt)
        setPhase('conflicts')
        return
      }
      const notice = freeBusyNotice(result.googleChecked)
      showToast(notice.message, notice.type)
      await commit(startsAt, endsAt, 'confirmed')
    } catch {
      // The availability check is advisory; if it fails (e.g. offline) don't
      // block the user — just schedule it, but say the check didn't run.
      showToast("Couldn't check for conflicts — scheduling anyway.", 'info')
      await commit(startsAt, endsAt, 'confirmed')
    } finally {
      setChecking(false)
    }
  }

  const busy = saving || checking

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/30 p-4">
      {phase === 'form' ? (
        <form
          onSubmit={handleSubmit}
          className="w-full max-w-sm rounded-2xl border border-gray-100 bg-white p-5 shadow-xl"
        >
          <h2 className="text-base font-semibold">Schedule interview</h2>
          <p className="mt-1 text-sm text-gray-500">
            {application.company} · {application.role}
          </p>

          <label className="mt-4 block">
            <span className="mb-1 block text-xs font-medium text-gray-600">Interview date</span>
            <input
              type="date"
              min={TODAY}
              value={date}
              onChange={(event) => setDate(event.target.value)}
              required
              autoFocus
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
            />
          </label>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label>
              <span className="mb-1 block text-xs font-medium text-gray-600">Start time</span>
              <input
                type="time"
                value={time}
                onChange={(event) => setTime(event.target.value)}
                required
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
              />
            </label>
            <label>
              <span className="mb-1 block text-xs font-medium text-gray-600">
                End time <span className="font-normal text-gray-400">(optional)</span>
              </span>
              <input
                type="time"
                value={endTime}
                onChange={(event) => setEndTime(event.target.value)}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
              />
            </label>
          </div>

          <p className={`mt-3 text-[11px] ${googleWillCheck ? 'text-emerald-600' : 'text-amber-600'}`}>
            {googleWillCheck
              ? '✓ Google connected — clashes with your calendar will be flagged'
              : '⚠ Google not connected — only your in-app events are checked'}
          </p>

          {error && <p className="mt-2 text-xs text-red-600">{error}</p>}

          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={busy}
              className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
            >
              Cancel move
            </button>
            <button
              type="submit"
              disabled={busy || !date || !time}
              className="rounded-lg bg-cyan-600 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-700 disabled:opacity-50"
            >
              {checking ? 'Checking…' : 'Schedule & move'}
            </button>
          </div>
        </form>
      ) : (
        <div className="w-full max-w-sm rounded-2xl border border-gray-100 bg-white p-5 shadow-xl">
          <h2 className="text-base font-semibold text-amber-700">Time conflict</h2>
          <p className="mt-1 text-sm text-gray-500">
            This time overlaps {conflicts.length} existing{' '}
            {conflicts.length === 1 ? 'event' : 'events'}
            {googleChecked ? ' (incl. your Google calendar)' : ''}:
          </p>

          <ul className="mt-3 space-y-1.5 max-h-40 overflow-y-auto">
            {conflicts.map((c, i) => (
              <li
                key={i}
                className="rounded-lg border border-amber-100 bg-amber-50/60 px-2.5 py-1.5"
              >
                <p className="text-xs font-medium text-gray-800 truncate">{c.title}</p>
                <p className="text-[11px] text-gray-500">{formatConflictRange(c.start, c.end)}</p>
              </li>
            ))}
          </ul>

          {!googleChecked && (
            <p className="mt-2 text-[11px] text-gray-400">
              Checked your in-app events only (Google Calendar not connected).
            </p>
          )}

          {error && <p className="mt-3 text-xs text-red-600">{error}</p>}

          <div className="mt-5 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => commit(pendingStartsAt, pendingEndsAt, 'confirmed')}
              disabled={busy}
              className="rounded-lg bg-cyan-600 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-700 disabled:opacity-50"
            >
              {saving ? 'Scheduling…' : 'Schedule anyway'}
            </button>
            <button
              type="button"
              onClick={() => commit(pendingStartsAt, pendingEndsAt, 'proposed')}
              disabled={busy}
              className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Keep in app only (don't add to Google)
            </button>
            <button
              type="button"
              onClick={() => {
                setPhase('form')
                setError(null)
              }}
              disabled={busy}
              className="rounded-lg px-3 py-2 text-xs font-medium text-gray-500 hover:bg-gray-50 disabled:opacity-50"
            >
              Change date &amp; time
            </button>
          </div>
        </div>
      )}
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
      <div className="w-full max-w-sm rounded-2xl border border-gray-100 bg-white p-5 shadow-xl">
        <h2 className="text-base font-semibold text-amber-700">Time conflict</h2>
        <p className="mt-1 text-sm text-gray-500">
          This interview overlaps {conflicts.length} existing{' '}
          {conflicts.length === 1 ? 'event' : 'events'}
          {googleChecked ? ' (incl. your Google calendar)' : ''}:
        </p>

        <ul className="mt-3 max-h-40 space-y-1.5 overflow-y-auto">
          {conflicts.map((c, i) => (
            <li key={i} className="rounded-lg border border-amber-100 bg-amber-50/60 px-2.5 py-1.5">
              <p className="truncate text-xs font-medium text-gray-800">{c.title}</p>
              <p className="text-[11px] text-gray-500">{formatConflictRange(c.start, c.end)}</p>
            </li>
          ))}
        </ul>

        {!googleChecked && (
          <p className="mt-2 text-[11px] text-gray-400">
            Checked your in-app events only (Google Calendar not connected).
          </p>
        )}

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => onResolve('confirmed')}
            className="rounded-lg bg-cyan-600 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-700"
          >
            Schedule anyway
          </button>
          <button
            type="button"
            onClick={() => onResolve('proposed')}
            className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
          >
            Keep in app only (don't add to Google)
          </button>
          <button
            type="button"
            onClick={() => onResolve('back')}
            className="rounded-lg px-3 py-2 text-xs font-medium text-gray-500 hover:bg-gray-50"
          >
            Change date &amp; time
          </button>
        </div>
      </div>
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
        className="w-full max-w-sm rounded-2xl border border-gray-100 bg-white p-5 shadow-xl"
      >
        <h2 className="text-base font-semibold">Set online assessment deadline</h2>
        <p className="mt-1 text-sm text-gray-500">
          {application.company} · {application.role}
        </p>

        <label className="mt-4 block">
          <span className="mb-1 block text-xs font-medium text-gray-600">OA deadline</span>
          <input
            type="date"
            min={TODAY}
            value={deadline}
            onChange={(event) => setDeadline(event.target.value)}
            required
            autoFocus
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
          />
        </label>

        {error && <p className="mt-3 text-xs text-red-600">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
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

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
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
