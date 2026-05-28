import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import type {
  Application,
  ApplicationStatus,
  Platform,
} from '@/features/applications/types'

type ApplicationDto = {
  id: string
  company: string
  role: string
  platform: string | null
  url: string | null
  status: ApplicationStatus
  notes: string | null
  deadline: string | null
  createdAt: string
  updatedAt: string
}

function toApplication(dto: ApplicationDto): Application {
  return {
    id: dto.id,
    company: dto.company,
    role: dto.role,
    platform: (dto.platform ?? 'Other') as Platform,
    status: dto.status,
    url: dto.url ?? undefined,
    notes: dto.notes ?? undefined,
    deadline: dto.deadline ?? undefined,
    createdAt: dto.createdAt,
  }
}

export function useApplications(accessToken: string | null) {
  const [loadedToken, setLoadedToken] = useState<string | null>(null)
  const [applications, setApplications] = useState<Application[]>([])
  const [error, setError] = useState<string | null>(null)

  const loading = Boolean(accessToken && loadedToken !== accessToken)
  const visibleApplications = loadedToken === accessToken ? applications : []

  const refresh = useCallback(async () => {
    if (!accessToken) return
    const token = accessToken
    try {
      const data = await api<{ applications: ApplicationDto[] }>(
        '/api/applications',
        { accessToken: token }
      )
      setLoadedToken(token)
      setApplications(data.applications.map(toApplication))
      setError(null)
    } catch (err) {
      setLoadedToken(token)
      setError(err instanceof Error ? err.message : 'Failed to load applications')
    }
  }, [accessToken])

  useEffect(() => {
    void Promise.resolve().then(refresh)
  }, [refresh])

  const create = useCallback(
    async (input: Omit<Application, 'id' | 'createdAt'>) => {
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
          },
        }
      )
      const app = toApplication(data.application)
      setApplications((prev) => [app, ...prev])
      return app
    },
    [accessToken]
  )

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

  return {
    applications: visibleApplications,
    loading,
    error,
    refresh,
    create,
    update,
    remove,
  }
}
