import { useEffect, useState } from 'react'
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

// KanbanBoard: top-level authenticated UI that displays applications by
// status and exposes create/update/delete via `useApplications`.
// Important: it receives `accessToken` from `App.tsx` and passes it to
// `useApplications`, which in turn includes the token on API requests.
// This component mostly handles presentation and delegates data logic to
// the hook and services.

const STATUSES: ApplicationStatus[] = ['wishlist', 'applied', 'oa', 'interview', 'offer', 'rejected', 'ghosted']
const PLATFORMS: Platform[] = ['LinkedIn', 'JobStreet', 'MyCareersFuture', 'Company Portal', 'Indeed', 'Other']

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
  const { applications, loading, error, refresh, create, update, remove } = useApplications(accessToken)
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
  const [showColumnPanel, setShowColumnPanel] = useState(false)
  const [showGhostedColumn, setShowGhostedColumn] = useState(() => {
    if (typeof window === 'undefined') return false

    const saved = window.localStorage.getItem('kanban-show-ghosted')
    return saved === null ? false : saved === 'true'
  })
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'company' | 'role'>('newest')

  const visibleStatuses = STATUSES.filter((status) => showGhostedColumn || status !== 'ghosted')
  const [draggingAppId, setDraggingAppId] = useState<string | null>(null)
  const [dragOverStatus, setDragOverStatus] = useState<ApplicationStatus | null>(null)
  const [statusOverrides, setStatusOverrides] = useState<Record<string, ApplicationStatus>>({})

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
    if (sortBy === 'oldest') return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  })
  const draggingApp = draggingAppId
    ? displayApplications.find((application) => application.id === draggingAppId)
    : null
  
  useEffect(() => {
    window.localStorage.setItem('kanban-show-ghosted', String(showGhostedColumn))
  }, [showGhostedColumn])

  useEffect(() => {
    if (!addPrefill) return

    const url = new URL(window.location.href)
    const prefillParams = ['company', 'role', 'platform', 'url', 'jobDescription', 'notes']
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
      const { documents, jobDescription, ...appFields } = data
      const newApp = await create({
        ...appFields,
        notes: appFields.notes,
        jobDescription,
      })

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

  async function handleUpdate(data: Omit<Application, 'id' | 'createdAt'>) {
    if (!editingApp) return
    try {
      setSubmitError(null)
      await update(editingApp.id, data)
      setEditingApp(null)
    } catch (err) {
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

  async function handleDragEnd(event: DragEndEvent) {
    const appId = String(event.active.id)
    const nextStatus = event.over?.id
    setDraggingAppId(null)
    setDragOverStatus(null)
    if (!isStatus(nextStatus)) return

    const app = applications.find(application => application.id === appId)
    if (!app || app.status === nextStatus) return

    try {
      setSubmitError(null)
      setSelectedApp(null)
      setStatusOverrides((prev) => ({ ...prev, [app.id]: nextStatus }))
      await update(app.id, { status: nextStatus })
      clearStatusOverride(app.id)
    } catch (err) {
      clearStatusOverride(app.id)
      setSubmitError(err instanceof Error ? err.message : 'Failed to update status')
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
    <div className="h-screen bg-gray-50 flex flex-col overflow-hidden">
      {/* Topbar */}
      <div className="bg-white border-b border-gray-100 px-5 h-12 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-emerald-500" />
          <span className="text-sm font-semibold">InternshipTracker</span>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative">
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
                    <span className="mb-1 block font-medium text-gray-500">Columns</span>
                    <label className="flex items-center justify-between gap-2 rounded-lg border border-gray-200 px-2.5 py-2 text-sm text-gray-700">
                      <span>Show Ghosted</span>
                      <input
                        type="checkbox"
                        checked={showGhostedColumn}
                        onChange={(e) => setShowGhostedColumn(e.target.checked)}
                        className="h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                      />
                    </label>
                  </label>

                  <label className="block">
                    <span className="mb-1 block font-medium text-gray-500">Sort</span>
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'company' | 'role')}
                      className="text-xs border border-gray-200 rounded-lg px-2 py-1"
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
                      setShowGhostedColumn(false)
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
            onClick={() => setShowColumnPanel((prev) => !prev)}
            className="text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
          >
            Columns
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
            AI Builder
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

      {showColumnPanel && (
        <div className="fixed inset-0 z-20 flex justify-end bg-black/10" onClick={() => setShowColumnPanel(false)}>
          <aside
            className="h-full w-72 border-l border-gray-200 bg-white shadow-2xl p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="text-xs uppercase tracking-wide text-gray-400">Board</p>
                <h3 className="text-sm font-semibold text-gray-900">Columns</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowColumnPanel(false)}
                className="text-xs text-gray-500 hover:text-gray-900"
              >
                Close
              </button>
            </div>

            <label className="flex items-center justify-between rounded-xl border border-gray-200 px-3 py-3 text-sm text-gray-700 hover:bg-gray-50">
              <span>Show Ghosted</span>
              <input
                type="checkbox"
                checked={showGhostedColumn}
                onChange={(e) => setShowGhostedColumn(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
              />
            </label>
          </aside>
        </div>
      )}

      {/* Add form overlay */}
      {showForm && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-10 p-4">
          <div>
            <AddApplicationForm
              key={addPrefill ? 'prefilled' : 'blank'}
              prefill={addPrefill}
              enableJobAndDocuments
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

      {selectedApp && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-10 p-4">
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
                {selectedApp.deadline && (
                  <div className="flex justify-between gap-3">
                    <span className="text-xs font-medium text-gray-500">Deadline</span>
                    <span className="text-right text-gray-800">
                      {formatDisplayDate(selectedApp.deadline)}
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
<<<<<<< HEAD
      {/* Body: leftmost calendar sidebar + board */}
      <div className="flex-1 min-h-0 flex">
        {/* Calendar sidebar — quick reference without leaving the board. */}
        <aside className="w-80 shrink-0 border-r border-gray-100 overflow-y-auto p-3">
          <CalendarPanel accessToken={accessToken} applications={applications} />
        </aside>
        {/* Board */}
        <div className="flex-1 min-h-0 overflow-x-auto overflow-y-hidden p-4">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <div className="flex gap-3 min-w-max h-full items-start">
              {STATUSES.map(status => (
                <KanbanColumn
                  key={status}
                  status={status}
                  applications={sortedApplications.filter(a => a.status === status)}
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
                />
              ))}
            </div>
          </DndContext>
        </div>
=======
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
            {visibleStatuses.map(status => (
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
>>>>>>> origin/main
      </div>
    </div>
  )
}

function isPlatform(value: string | null | undefined): value is Platform {
  return PLATFORMS.includes(value as Platform)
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
  const jobDescription = params.get('jobDescription')?.trim()
  const notes = params.get('notes')?.trim()

  if (!company && !role && !platformParam && !url && !jobDescription && !notes) return undefined

  return {
    company: company ?? undefined,
    role: role ?? undefined,
    platform: isPlatform(platformParam) ? platformParam : undefined,
    url: url ?? undefined,
    notes: notes ?? undefined,
    jobDescription: jobDescription ?? undefined,
    status: 'wishlist',
  }
}
