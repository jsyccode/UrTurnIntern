import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import type { Application, ApplicationStatus, Platform } from '@/features/applications/types'
import type {
  ApplicationDocument,
  Document,
  DocumentKind,
  LinkedApplicationDocument,
  UploadedApplicationDocument,
} from '@/features/documents/types'
import { KanbanColumn } from './KanbanColumn'
import { AddApplicationForm } from '@/features/applications/components/AddApplicationForm'
import { useApplications } from '@/features/applications/hooks/useApplications'

// KanbanBoard: top-level authenticated UI that displays applications by
// status and exposes create/update/delete via `useApplications`.
// Important: it receives `accessToken` from `App.tsx` and passes it to
// `useApplications`, which in turn includes the token on API requests.
// This component mostly handles presentation and delegates data logic to
// the hook and services.

const STATUSES: ApplicationStatus[] = ['wishlist', 'applied', 'oa', 'interview', 'offer', 'rejected']
const PLATFORMS: Platform[] = ['LinkedIn', 'JobStreet', 'MyCareersFuture', 'Company Portal', 'Indeed', 'Other']
const DOCUMENT_KIND_OPTIONS: { value: DocumentKind; label: string }[] = [
  { value: 'resume', label: 'Resumes' },
  { value: 'cover_letter', label: 'CV / Cover Letters' },
  { value: 'transcript', label: 'Transcripts' },
  { value: 'certificate', label: 'Certificates' },
  { value: 'other', label: 'Other' },
]

function formatDisplayDate(date: string) {
  return date.slice(0, 10)
}

interface Props {
  accessToken: string
  userEmail: string
  onLogout: () => void | Promise<void>
  onOpenDocuments?: () => void
  libraryDocuments?: Document[]
  documentsByApplication: Record<string, ApplicationDocument[]>
  onDocumentsByApplicationChange: Dispatch<SetStateAction<Record<string, ApplicationDocument[]>>>
}

export function KanbanBoard({
  accessToken,
  userEmail,
  onLogout,
  onOpenDocuments,
  libraryDocuments = [],
  documentsByApplication,
  onDocumentsByApplicationChange,
}: Props) {
  const { applications, loading, error, create, update, remove } = useApplications(accessToken)
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  )
  const [addPrefill, setAddPrefill] = useState<Partial<Application> | undefined>(
    () => getInitialAddPrefill()
  )
  const [showForm, setShowForm] = useState(() => Boolean(addPrefill))
  const [editingApp, setEditingApp] = useState<Application | null>(null)
  const [selectedApp, setSelectedApp] = useState<Application | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)

  useEffect(() => {
    if (!addPrefill) return

    const url = new URL(window.location.href)
    const prefillParams = ['company', 'role', 'platform', 'url', 'jobDescription', 'notes']
    prefillParams.forEach(param => {
      url.searchParams.delete(param)
    })
    window.history.replaceState({}, '', url)
  }, [addPrefill])

  // Called by the AddApplicationForm. Delegates to the hook's `create`.
  // Error handling here is purely for UX; the hook throws on auth missing.
  async function handleAdd(data: Omit<Application, 'id' | 'createdAt'>) {
    try {
      setSubmitError(null)
      await create(data)
      setShowForm(false)
      setAddPrefill(undefined)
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
      onDocumentsByApplicationChange(current => {
        const next = { ...current }
        delete next[app.id]
        return next
      })
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to delete')
    }
  }

  async function handleDragEnd(event: DragEndEvent) {
    const nextStatus = event.over?.id
    if (!isStatus(nextStatus)) return

    const app = applications.find(application => application.id === event.active.id)
    if (!app || app.status === nextStatus) return

    try {
      setSubmitError(null)
      setSelectedApp(null)
      await update(app.id, { status: nextStatus })
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to update status')
    }
  }

  function handleAddDocuments(app: Application, files: FileList) {
    const newDocuments = Array.from(files).map((file, index) => ({
      id: `${app.id}-${Date.now()}-${index}-${file.name}`,
      name: file.name,
      source: 'upload' as const,
      type: file.type,
      url: URL.createObjectURL(file),
    }))

    onDocumentsByApplicationChange(current => ({
      ...current,
      [app.id]: [...(current[app.id] ?? []), ...newDocuments],
    }))
  }

  function handleLinkLibraryDocument(app: Application, document: Document) {
    const linkedDocument: LinkedApplicationDocument = {
      id: `${app.id}-library-${document.id}`,
      name: document.name,
      source: 'library',
      fileName: document.fileName,
      libraryDocumentId: document.id,
    }

    onDocumentsByApplicationChange(current => {
      const existing = current[app.id] ?? []
      if (existing.some(item => item.source === 'library' && item.libraryDocumentId === document.id)) {
        return current
      }

      return {
        ...current,
        [app.id]: [...existing, linkedDocument],
      }
    })
  }

  function handleRemoveDocument(app: Application, documentId: string) {
    onDocumentsByApplicationChange(current => ({
      ...current,
      [app.id]: (current[app.id] ?? []).filter(document => document.id !== documentId),
    }))
  }

  function getApplicationDocumentCount(appId: string) {
    return documentsByApplication[appId]?.length ?? 0
  }

  const selectedDocuments = selectedApp ? documentsByApplication[selectedApp.id] ?? [] : []

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Topbar */}
      <div className="bg-white border-b border-gray-100 px-5 h-12 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-emerald-500" />
          <span className="text-sm font-semibold">InternshipTracker</span>
        </div>
        <div className="flex items-center gap-3">
          {/* Show the current user's email for quick context. */}
          <span className="text-xs text-gray-500 hidden sm:inline">{userEmail}</span>
          <button
            onClick={() => onOpenDocuments?.()}
            className="text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
          >
            Documents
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
          <button
            onClick={() => onLogout()}
            className="text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors text-gray-600"
          >
            Sign out
          </button>
        </div>
      </div>

      {/* Add form overlay */}
      {showForm && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-10 p-4">
          <div>
            <AddApplicationForm
              key={addPrefill ? 'prefilled' : 'blank'}
              prefill={addPrefill}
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
          <div className="bg-white border border-gray-100 rounded-2xl p-5 max-w-md w-full">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h2 className="text-base font-semibold">{selectedApp.company}</h2>
                <p className="text-sm text-gray-500">{selectedApp.role}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedApp(null)}
                className="text-xs text-gray-500 hover:text-gray-900"
              >
                Close
              </button>
            </div>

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
              {selectedApp.notes && (
                <div>
                  <p className="text-xs font-medium text-gray-500 mb-1">Notes</p>
                  <p className="text-sm text-gray-700 whitespace-pre-wrap">{selectedApp.notes}</p>
                </div>
              )}
              <DocumentUploadSection
                documents={selectedDocuments}
                libraryDocuments={libraryDocuments}
                onAddDocuments={(files) => handleAddDocuments(selectedApp, files)}
                onLinkLibraryDocument={(document) => handleLinkLibraryDocument(selectedApp, document)}
                onRemoveDocument={(documentId) => handleRemoveDocument(selectedApp, documentId)}
                onOpenDocuments={onOpenDocuments}
              />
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

      {/* Board */}
      <div className="p-4 overflow-x-auto">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <div className="flex gap-3 min-w-max">
            {STATUSES.map(status => (
              <KanbanColumn
                key={status}
                status={status}
                applications={applications.filter(a => a.status === status)}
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
                getDocumentCount={getApplicationDocumentCount}
              />
            ))}
          </div>
        </DndContext>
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

function DocumentUploadSection({
  documents,
  libraryDocuments,
  onAddDocuments,
  onLinkLibraryDocument,
  onRemoveDocument,
  onOpenDocuments,
}: {
  documents: ApplicationDocument[]
  libraryDocuments: Document[]
  onAddDocuments: (files: FileList) => void
  onLinkLibraryDocument: (document: Document) => void
  onRemoveDocument: (documentId: string) => void
  onOpenDocuments?: () => void
}) {
  const [previewDocument, setPreviewDocument] = useState<UploadedApplicationDocument | null>(null)
  const [showLibraryPicker, setShowLibraryPicker] = useState(false)
  const [selectedLibraryKind, setSelectedLibraryKind] = useState<DocumentKind | null>(null)
  const filteredLibraryDocuments = selectedLibraryKind
    ? libraryDocuments.filter(document => document.kind === selectedLibraryKind)
    : []

  function handleFiles(files: FileList | null) {
    if (files && files.length > 0) {
      onAddDocuments(files)
    }
  }

  return (
    <div className="pt-2">
      <div className="flex items-center justify-between gap-3 mb-2">
        <p className="text-xs font-medium text-gray-500">Documents</p>
        <button
          type="button"
          onClick={onOpenDocuments}
          className="text-xs text-emerald-700 hover:text-emerald-900"
        >
          Open Documents tab
        </button>
      </div>
      <input
        id="selected-application-documents"
        type="file"
        multiple
        className="hidden"
        onChange={(event) => {
          handleFiles(event.target.files)
          event.target.value = ''
        }}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label
          htmlFor="selected-application-documents"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault()
            handleFiles(event.dataTransfer.files)
          }}
          className="block rounded-lg border border-dashed border-gray-200 px-3 py-4 text-center text-xs text-gray-500 hover:border-gray-300 hover:bg-gray-50 cursor-pointer"
        >
          Upload from computer
        </label>
        <button
          type="button"
          onClick={() => {
            setShowLibraryPicker(current => !current)
            setSelectedLibraryKind(null)
          }}
          className="rounded-lg border border-gray-200 px-3 py-4 text-center text-xs text-gray-600 hover:border-gray-300 hover:bg-gray-50"
        >
          Attach from Documents
        </button>
      </div>
      {showLibraryPicker && (
        <div className="mt-2 rounded-lg border border-gray-100 bg-gray-50 p-2">
          {libraryDocuments.length === 0 ? (
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-gray-500">No documents in the Documents tab yet.</p>
              <button
                type="button"
                onClick={onOpenDocuments}
                className="text-xs text-emerald-700 hover:text-emerald-900 flex-shrink-0"
              >
                Upload there
              </button>
            </div>
          ) : !selectedLibraryKind ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
              {DOCUMENT_KIND_OPTIONS.map(option => {
                const count = libraryDocuments.filter(document => document.kind === option.value).length

                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setSelectedLibraryKind(option.value)}
                    className="rounded-md px-2 py-2 text-left text-xs hover:bg-white"
                  >
                    <span className="block font-medium text-gray-700">{option.label}</span>
                    <span className="block text-gray-400">{count} available</span>
                  </button>
                )
              })}
            </div>
          ) : (
            <div>
              <button
                type="button"
                onClick={() => setSelectedLibraryKind(null)}
                className="mb-2 text-xs text-gray-500 hover:text-gray-900"
              >
                Back to categories
              </button>
              {filteredLibraryDocuments.length === 0 ? (
                <p className="text-xs text-gray-500">No documents in this category yet.</p>
              ) : (
                <div className="space-y-1 max-h-36 overflow-y-auto">
                  {filteredLibraryDocuments.map(document => {
                    const alreadyLinked = documents.some(item => (
                      item.source === 'library' && item.libraryDocumentId === document.id
                    ))

                    return (
                      <button
                        key={document.id}
                        type="button"
                        onClick={() => onLinkLibraryDocument(document)}
                        disabled={alreadyLinked}
                        className="w-full rounded-md px-2 py-1.5 text-left text-xs hover:bg-white disabled:cursor-default disabled:text-gray-400"
                      >
                        <span className="block font-medium text-gray-700">{document.name}</span>
                        <span className="block text-gray-400">
                          {alreadyLinked ? 'Already attached' : document.fileName}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {documents.length > 0 && (
        <div className="mt-2 space-y-1">
          {documents.map(document => (
            <div key={document.id} className="flex items-center justify-between gap-2 rounded-md bg-gray-50 px-2 py-1.5">
              <button
                type="button"
                onClick={() => {
                  if (document.source === 'upload') {
                    setPreviewDocument(document)
                  } else {
                    setPreviewDocument(null)
                    onOpenDocuments?.()
                  }
                }}
                className="min-w-0 text-left text-sm text-blue-600 hover:underline truncate"
              >
                {document.name}
                <span className="ml-1 text-xs text-gray-400">
                  {document.source === 'library' ? '(Documents tab)' : '(Uploaded)'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onRemoveDocument(document.id)}
                className="text-xs text-gray-400 hover:text-red-600 flex-shrink-0"
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
      {previewDocument && (
        <div className="mt-3 rounded-lg border border-gray-100 bg-gray-50 p-2">
          <div className="flex items-center justify-between gap-3 mb-2">
            <p className="text-xs font-medium text-gray-600 truncate">{previewDocument.name}</p>
            <a
              href={previewDocument.url}
              target="_blank"
              rel="noreferrer"
              className="text-xs text-blue-600 hover:underline flex-shrink-0"
            >
              Open file
            </a>
          </div>
          {previewDocument.type.startsWith('image/') ? (
            <img
              src={previewDocument.url}
              alt={previewDocument.name}
              className="max-h-64 w-full rounded-md object-contain bg-white"
            />
          ) : (
            <p className="text-xs text-gray-500">
              Preview is only available for images. Use Open file to view this document.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function getInitialAddPrefill(): Partial<Application> | undefined {
  const params = new URLSearchParams(window.location.search)
  const company = params.get('company')?.trim()
  const role = params.get('role')?.trim()
  const platformParam = params.get('platform')?.trim()
  const url = params.get('url')?.trim()
  const notes = (params.get('jobDescription') ?? params.get('notes'))?.trim()

  if (!company && !role && !platformParam && !url && !notes) return undefined

  return {
    company: company ?? undefined,
    role: role ?? undefined,
    platform: isPlatform(platformParam) ? platformParam : undefined,
    url: url ?? undefined,
    notes: notes ?? undefined,
    status: 'wishlist',
  }
}
