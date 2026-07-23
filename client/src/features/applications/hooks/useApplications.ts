import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import type {
  Application,
  ApplicationDocumentSummary,
  ApplicationResumeSummary,
  ApplicationStatus,
  Platform,
} from '@/features/applications/types'

// Hook: `useApplications`
// Purpose: encapsulate loading, creating, updating and deleting
// of `Application` records for the authenticated user.
// Important: this hook expects an `accessToken` (Supabase session token)
// which it includes in API requests. The server validates that token and
// maps it to a user id before performing DB operations.

type ApplicationDto = {
  id: string
  company: string
  role: string
  platform: string | null
  url: string | null
  status: ApplicationStatus
  jobDescription: string | null
  notes: string | null
  deadline: string | null
  roleCategory: string | null
  industry: string | null
  createdAt: string
  updatedAt: string
  documentCount: number
  resume: ApplicationResumeSummary | null
  otherDocuments: ApplicationDocumentSummary[]
}

// Convert API DTOs to the client-side `Application` shape used in the UI.
function toApplication(dto: ApplicationDto): Application {
  return {
    id: dto.id,
    company: dto.company,
    role: dto.role,
    platform: (dto.platform ?? 'Other') as Platform,
    status: dto.status,
    url: dto.url ?? undefined,
    jobDescription: dto.jobDescription ?? undefined,
    notes: dto.notes ?? undefined,
    deadline: dto.deadline ?? undefined,
    roleCategory: dto.roleCategory ?? undefined,
    industry: dto.industry ?? undefined,
    createdAt: dto.createdAt,
    documentCount: dto.documentCount,
    resume: dto.resume,
    otherDocuments: dto.otherDocuments,
  }
}

export function useApplications(accessToken: string | null) {
  const [applications, setApplications] = useState<Application[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Refresh: GET /api/applications
  // - Only runs if `accessToken` is present.
  // - The `api` helper will include the Authorization header.
  const refresh = useCallback(async () => {
    if (!accessToken) return []
    setLoading(true)
    setError(null)
    try {
      const data = await api<{ applications: ApplicationDto[] }>(
        '/api/applications',
        { accessToken }
      )
      // Map server DTOs to the local model used by the UI.
      const nextApplications = data.applications.map(toApplication)
      setApplications(nextApplications)
      return nextApplications
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load applications')
      return []
    } finally {
      setLoading(false)
    }
  }, [accessToken])

  useEffect(() => {
    // Auto-refresh when accessToken changes (e.g., user signs in/out).
    void Promise.resolve().then(refresh)
  }, [refresh])

  // Create: POST /api/applications
  // - Throws if no `accessToken` (not authenticated locally).
  // - Sends optional nullable fields as `null` to match server shape.
  const create = useCallback(
    async (input: Omit<Application, 'id' | 'createdAt'> & { resumeId?: string | null }) => {
      if (!accessToken) throw new Error('Not authenticated')
      const data = await api<{ application: ApplicationDto }>(
        '/api/applications',
        {
          method: 'POST',
          accessToken,
          body: {
            company: input.company,
            role: input.role,
            platform: input.platform,
            url: input.url || null,
            status: input.status,
            notes: input.notes || null,
            deadline: input.deadline || null,
            resumeId: input.resumeId ?? null,
          },
        }
      )
      const app = {
        ...toApplication(data.application),
        jobDescription: input.jobDescription || data.application.jobDescription || undefined,
      }
      // Prepend the created application to local state for immediate UX.
      setApplications((prev) => [app, ...prev])
      return app
    },
    [accessToken]
  )

  // Update: PATCH /api/applications/:id
  // - Normalizes optional fields so the server receives `null` when
  //   the client intends to clear a value.
  const update = useCallback(
    async (id: string, patch: Partial<Omit<Application, 'id' | 'createdAt'>>) => {
      if (!accessToken) throw new Error('Not authenticated')
      const body: Record<string, unknown> = { ...patch }
      if ('notes' in patch) body.notes = patch.notes ?? null
      if ('url' in patch) body.url = patch.url ?? null
      if ('deadline' in patch) body.deadline = patch.deadline ?? null
      const data = await api<{ application: ApplicationDto }>(
        `/api/applications/${id}`,
        { method: 'PATCH', accessToken, body }
      )
      const app = toApplication(data.application)
      setApplications((prev) => prev.map((a) => (a.id === id ? app : a)))
      return app
    },
    [accessToken]
  )

  // Remove: DELETE /api/applications/:id
  const remove = useCallback(
    async (id: string) => {
      if (!accessToken) throw new Error('Not authenticated')
      await api<void>(`/api/applications/${id}`, {
        method: 'DELETE',
        accessToken,
      })
      setApplications((prev) => prev.filter((a) => a.id !== id))
    },
    [accessToken]
  )

  // Sets (or clears, with `null`) which resume library entry is submitted
  // for this application. Kept separate from `update` since `resume` on
  // `Application` is a read-only derived summary, not a field the client
  // can write directly — the server resolves the actual resume title/name.
  const setResume = useCallback(
    async (id: string, resumeId: string | null) => {
      if (!accessToken) throw new Error('Not authenticated')
      const data = await api<{ application: ApplicationDto }>(
        `/api/applications/${id}`,
        { method: 'PATCH', accessToken, body: { resumeId } }
      )
      const app = toApplication(data.application)
      setApplications((prev) => prev.map((a) => (a.id === id ? app : a)))
      return app
    },
    [accessToken]
  )

  return { applications, loading, error, refresh, create, update, remove, setResume }
}
