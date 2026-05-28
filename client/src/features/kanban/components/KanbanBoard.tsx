import { useState } from 'react'
import type { Application, ApplicationStatus } from '@/features/applications/types'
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

interface Props {
  accessToken: string
  userEmail: string
  onLogout: () => void | Promise<void>
  onOpenDocuments?: () => void
}

export function KanbanBoard({ accessToken, userEmail, onLogout, onOpenDocuments }: Props) {
  // The hook encapsulates all application data operations using the token.
  const { applications, loading, error, create } = useApplications(accessToken)
  const [showForm, setShowForm] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  // Called by the AddApplicationForm. Delegates to the hook's `create`.
  // Error handling here is purely for UX; the hook throws on auth missing.
  async function handleAdd(data: Omit<Application, 'id' | 'createdAt'>) {
    try {
      setSubmitError(null)
      await create(data)
      setShowForm(false)
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to create')
    }
  }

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
            onClick={() => setShowForm(true)}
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
              onSubmit={handleAdd}
              onCancel={() => {
                setShowForm(false)
                setSubmitError(null)
              }}
            />
            {submitError && (
              <p className="text-xs text-red-600 mt-2 text-center">{submitError}</p>
            )}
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
        <div className="flex gap-3 min-w-max">
          {STATUSES.map(status => (
            <KanbanColumn
              key={status}
              status={status}
              applications={applications.filter(a => a.status === status)}
            />
          ))}
        </div>
      </div>
    </div>
  )
}
