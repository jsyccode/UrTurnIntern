import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  BarChart3,
  Bot,
  CalendarDays,
  ChevronDown,
  ClipboardList,
  EyeOff,
  Filter,
  LayoutDashboard,
  LogOut,
  ListTodo,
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
type SortOption = 'newest' | 'oldest' | 'company' | 'role'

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
  const [showFilterMenu, setShowFilterMenu] = useState(false)
  const [showGhostedPanel, setShowGhostedPanel] = useState(false)
  const [showCalendar, setShowCalendar] = useState(() => window.innerWidth >= 1024)
  const [showToday, setShowToday] = useState(true)
  const [showProfileMenu, setShowProfileMenu] = useState(false)
  const [sortBy, setSortBy] = useState<SortOption>('newest')
  const [ghostedPlatformFilter, setGhostedPlatformFilter] = useState<'all' | Platform>('all')
  const [ghostedSortBy, setGhostedSortBy] = useState<SortOption>('newest')
  const [showGhostedFilterMenu, setShowGhostedFilterMenu] = useState(false)
  const [draggingAppId, setDraggingAppId] = useState<string | null>(null)
  const [dragOverStatus, setDragOverStatus] = useState<ApplicationStatus | null>(null)
  const [statusOverrides, setStatusOverrides] = useState<Record<string, ApplicationStatus>>({})
  const [pendingInterviewApp, setPendingInterviewApp] = useState<Application | null>(null)
  const [pendingOaApp, setPendingOaApp] = useState<Application | null>(null)
  const filterMenuRef = useRef<HTMLDivElement>(null)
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

  const sortedApplications = sortApplications(visibleApplications, sortBy)
  const ghostedApplications = sortApplications(
    displayApplications.filter((app) => {
      const matchesPlatform = ghostedPlatformFilter === 'all' || app.platform === ghostedPlatformFilter
      return app.status === 'ghosted' && matchesPlatform
    }),
    ghostedSortBy,
    'deadline'
  )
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

  useEffect(() => {
    if (!showFilterMenu) return

    function closeFilterMenuOnOutsideClick(event: PointerEvent) {
      if (!filterMenuRef.current?.contains(event.target as Node)) {
        setShowFilterMenu(false)
      }
    }

    document.addEventListener('pointerdown', closeFilterMenuOnOutsideClick)
    return () => document.removeEventListener('pointerdown', closeFilterMenuOnOutsideClick)
  }, [showFilterMenu])

  useEffect(() => {
    if (!showGhostedPanel) {
      setShowGhostedFilterMenu(false)
    }
  }, [showGhostedPanel])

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
      const newApp = await create({
        ...appFields,
        notes: appFields.notes,
        jobDescription,
      })
      showToast(`${newApp.company} application added`, 'success')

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
          applicationData.status !== 'oa' &&
          applicationData.status !== 'ghosted'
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
        await removeInterviewEvent(editingApp.id)
      }
      setEditingApp(null)
      showToast('Application updated', 'success')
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
      const updatePayload: Partial<Application> = { status: nextStatus }
      if (nextStatus !== 'ghosted') {
        const automaticDeadline = getAutomaticDeadline(nextStatus)
        if (automaticDeadline) {
          updatePayload.deadline = automaticDeadline
        }
      } else if (app.deadline) {
        updatePayload.deadline = app.deadline
      }
      await update(app.id, updatePayload)
      if (app.status === 'interview') {
        await removeInterviewEvent(app.id)
      }
      clearStatusOverride(app.id)
      showToast(`Moved to ${statusLabel(nextStatus)}`, 'success')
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
      await update(app.id, { status: 'ghosted', deadline: app.deadline })
      if (app.status === 'interview') {
        await removeInterviewEvent(app.id)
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
        await removeInterviewEvent(app.id)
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

  async function removeInterviewEvent(applicationId: string) {
    const existingEvent = interviewEventsByApplication.get(applicationId)
    if (existingEvent) await removeCalendarEvent(existingEvent.id)
  }

  return (
    <div className="h-screen bg-slate-50 flex flex-col overflow-hidden">
      <header className="bg-white border-b border-slate-200 px-4 sm:px-5 h-14 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-600 text-white">
            <ClipboardList size={17} />
          </div>
          <div>
            <span className="block text-sm font-semibold text-slate-900">InternshipTracker</span>
            <span className="hidden text-[10px] text-slate-400 sm:block">Your internship search workspace</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setAddPrefill(undefined)
              setSubmitError(null)
              setShowForm(true)
            }}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700"
          >
            <Plus size={14} />
            <span className="hidden sm:inline">Add application</span>
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowProfileMenu((current) => !current)}
              className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
            >
              <UserRound size={15} />
              <span className="hidden max-w-36 truncate md:inline">{userEmail}</span>
              <ChevronDown size={13} />
            </button>
            {showProfileMenu && (
              <div className="absolute right-0 top-11 z-30 w-52 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                <p className="truncate px-2 py-1.5 text-xs text-slate-500">{userEmail}</p>
                <button
                  type="button"
                  onClick={() => onLogout()}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-xs text-red-600 hover:bg-red-50"
                >
                  <LogOut size={14} />
                  Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {showGhostedPanel && (
        <div className="fixed inset-0 z-20 flex justify-end bg-black/10" onClick={() => setShowGhostedPanel(false)}>
          <aside
            className="h-full w-[min(350px,100vw)] border-l border-gray-200 bg-white shadow-2xl p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex h-[calc(100vh-3rem)] flex-col gap-3 overflow-y-auto pr-1">
              <div className="relative flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowGhostedFilterMenu((current) => !current)}
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                    ghostedPlatformFilter !== 'all' || ghostedSortBy !== 'newest'
                      ? 'border-blue-200 bg-blue-50 text-blue-700'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Filter size={14} />
                  Filter & sort
                </button>
                {showGhostedFilterMenu && (
                  <FilterMenu
                    platform={ghostedPlatformFilter}
                    sort={ghostedSortBy}
                    onPlatformChange={setGhostedPlatformFilter}
                    onSortChange={setGhostedSortBy}
                    onClose={() => setShowGhostedFilterMenu(false)}
                  />
                )}
              </div>
              <KanbanColumn
                status="ghosted"
                applications={ghostedApplications}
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
                interviewEventsByApplication={interviewEventsByApplication}
              />
            </div>
          </aside>
        </div>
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
                      {selectedApp.deadline.slice(0, 10)}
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

      <div className="relative flex min-h-0 flex-1">
        <nav className="flex w-14 shrink-0 flex-col items-center gap-1 border-r border-slate-200 bg-white py-3 sm:w-48 sm:items-stretch sm:px-2">
          <NavButton icon={<LayoutDashboard size={16} />} label="Board" active />
          <NavButton
            icon={<CalendarDays size={16} />}
            label="Calendar"
            active={showCalendar}
            onClick={() => setShowCalendar((current) => !current)}
          />
          <NavButton
            icon={<ListTodo size={16} />}
            label="Today"
            active={showToday}
            onClick={() => setShowToday((current) => !current)}
          />
          <NavButton
            icon={<BarChart3 size={16} />}
            label="Analytics"
            onClick={async () => {
              const latestApplications = await refresh()
              onOpenAnalytics?.(latestApplications.length > 0 ? latestApplications : applications)
            }}
          />
          <NavButton icon={<ClipboardList size={16} />} label="Resumes" onClick={onOpenResumes} />
          <NavButton icon={<Bot size={16} />} label="AI Builder" onClick={onOpenAIBuilder} />
          <div className="my-2 border-t border-slate-100" />
          <NavButton
            icon={<EyeOff size={16} />}
            label="Ghosted"
            onClick={() => setShowGhostedPanel(true)}
          />
        </nav>

        {showCalendar && (
          <aside className="absolute inset-y-0 left-14 z-20 w-[min(18rem,calc(100vw-3.5rem))] shrink-0 overflow-y-auto border-r border-slate-200 bg-slate-50 p-3 shadow-xl sm:left-48 lg:static lg:z-auto lg:shadow-none">
            <CalendarPanel
              accessToken={accessToken}
              applications={applications}
              events={calendarEvents}
              loading={calendarLoading}
              error={calendarError}
              onRemoveEvent={removeCalendarEvent}
              onRefreshEvents={refreshCalendarEvents}
            />
          </aside>
        )}

        <main className="flex min-w-0 flex-1 flex-col">
          <div className="border-b border-slate-200 bg-white px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-base font-semibold text-slate-900">Application board</h1>
                <p className="text-xs text-slate-500">
                  {applications.length} application{applications.length === 1 ? '' : 's'} across your pipeline
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div ref={filterMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setShowFilterMenu((current) => !current)}
                    className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                      statusFilter !== 'all' || platformFilter !== 'all'
                        ? 'border-blue-200 bg-blue-50 text-blue-700'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Filter size={14} />
                    Filter & sort
                  </button>
                  {showFilterMenu && (
                    <FilterMenu
                      status={statusFilter}
                      platform={platformFilter}
                      sort={sortBy}
                      onStatusChange={setStatusFilter}
                      onPlatformChange={setPlatformFilter}
                      onSortChange={setSortBy}
                      onClose={() => setShowFilterMenu(false)}
                    />
                  )}
                </div>
              </div>
            </div>
          </div>

          {(loading || error || submitError || analyzingAppIds.length > 0) && (
            <div className="space-y-1 px-4 pt-3">
              {loading && <p className="text-xs text-slate-500">Loading applications…</p>}
              {error && <p className="text-xs text-red-600">{error}</p>}
              {submitError && !showForm && !editingApp && <p className="text-xs text-red-600">{submitError}</p>}
              {analyzingAppIds.length > 0 && (
                <p className="flex items-center gap-2 text-xs text-blue-600">
                  <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" />
                  Analyzing job description…
                </p>
              )}
            </div>
          )}

          {showToday && (
            <div className="px-4 pt-4">
              <TodayPanel
                applications={applications}
                events={calendarEvents}
                onOpenApplication={setSelectedApp}
              />
            </div>
          )}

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
        </main>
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
        className="w-full max-w-sm rounded-2xl border border-gray-100 bg-white p-5 shadow-xl"
      >
        <h2 className="text-base font-semibold">Schedule interview</h2>
        <p className="mt-1 text-sm text-gray-500">
          {application.company} · {application.role}
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <label>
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
        </div>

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

function NavButton({
  icon,
  label,
  active = false,
  onClick,
}: {
  icon: ReactNode
  label: string
  active?: boolean
  onClick?: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-medium transition sm:justify-start ${
        active
          ? 'bg-emerald-50 text-emerald-700'
          : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
      }`}
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </button>
  )
}

function FilterMenu({
  status,
  platform,
  sort,
  onStatusChange,
  onPlatformChange,
  onSortChange,
  onClose,
}: {
  status?: 'all' | ApplicationStatus
  platform: 'all' | Platform
  sort: SortOption
  onStatusChange?: (value: 'all' | ApplicationStatus) => void
  onPlatformChange: (value: 'all' | Platform) => void
  onSortChange: (value: SortOption) => void
  onClose: () => void
}) {
  const showStatusFilter = status !== undefined && onStatusChange

  return (
    <div className="absolute right-0 top-11 z-30 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
      <div className="space-y-3">
        {showStatusFilter && (
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-500">Status</span>
            <select
              value={status}
              onChange={(event) => onStatusChange(event.target.value as 'all' | ApplicationStatus)}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm"
            >
              <option value="all">All statuses</option>
              {BOARD_STATUSES.map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}
            </select>
          </label>
        )}
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-500">Platform</span>
          <select
            value={platform}
            onChange={(event) => onPlatformChange(event.target.value as 'all' | Platform)}
            className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm"
          >
            <option value="all">All platforms</option>
            {PLATFORMS.map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-500">Sort</span>
          <select
            value={sort}
            onChange={(event) => onSortChange(event.target.value as SortOption)}
            className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="company">Company A–Z</option>
            <option value="role">Role A–Z</option>
          </select>
        </label>
      </div>
      <div className="mt-3 flex items-center justify-between">
        <button
          type="button"
          onClick={() => {
            onStatusChange?.('all')
            onPlatformChange('all')
            onSortChange('newest')
          }}
          className="text-xs text-slate-500 hover:text-slate-900"
        >
          Reset
        </button>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
        >
          Done
        </button>
      </div>
    </div>
  )
}

function sortApplications(
  applications: Application[],
  sortBy: SortOption,
  dateField: 'createdAt' | 'deadline' = 'createdAt'
) {
  return [...applications].sort((a, b) => {
    if (sortBy === 'company') return a.company.localeCompare(b.company)
    if (sortBy === 'role') return a.role.localeCompare(b.role)
    return compareApplicationDates(a, b, dateField, sortBy)
  })
}

function compareApplicationDates(
  a: Application,
  b: Application,
  dateField: 'createdAt' | 'deadline',
  sortBy: 'newest' | 'oldest'
) {
  const aDate = getApplicationDateTime(a, dateField)
  const bDate = getApplicationDateTime(b, dateField)

  if (aDate === null && bDate === null) return 0
  if (aDate === null) return 1
  if (bDate === null) return -1

  return sortBy === 'oldest' ? aDate - bDate : bDate - aDate
}

function getApplicationDateTime(application: Application, dateField: 'createdAt' | 'deadline') {
  const value = dateField === 'deadline' ? application.deadline : application.createdAt
  if (!value) return null
  return new Date(value).getTime()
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
