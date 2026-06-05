import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import type { CreateResumeRequest, ResumeDto, UpdateResumeRequest } from '@/features/resumes/types'

export function useResumes(accessToken: string | null) {
  const [resumes, setResumes] = useState<ResumeDto[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!accessToken) return
    setLoading(true)
    setError(null)
    try {
      const data = await api<{ resumes: ResumeDto[] }>('/api/resumes', { accessToken })
      setResumes(data.resumes)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load resumes')
    } finally {
      setLoading(false)
    }
  }, [accessToken])

  useEffect(() => {
    void Promise.resolve().then(refresh)
  }, [refresh])

  const createResume = useCallback(
    async (input: CreateResumeRequest) => {
      if (!accessToken) throw new Error('Not authenticated')
      const data = await api<{ resume: ResumeDto }>('/api/resumes', {
        method: 'POST',
        accessToken,
        body: input,
      })
      setResumes((prev) => [data.resume, ...prev])
      return data.resume
    },
    [accessToken]
  )

  const updateResume = useCallback(
    async (id: string, patch: UpdateResumeRequest) => {
      if (!accessToken) throw new Error('Not authenticated')
      const data = await api<{ resume: ResumeDto }>(`/api/resumes/${id}`, {
        method: 'PATCH',
        accessToken,
        body: patch,
      })
      setResumes((prev) => prev.map((r) => (r.id === id ? data.resume : r)))
      return data.resume
    },
    [accessToken]
  )

  const deleteResume = useCallback(
    async (id: string) => {
      if (!accessToken) throw new Error('Not authenticated')
      await api<void>(`/api/resumes/${id}`, { method: 'DELETE', accessToken })
      setResumes((prev) => prev.filter((r) => r.id !== id))
    },
    [accessToken]
  )

  return { resumes, loading, error, refresh, createResume, updateResume, deleteResume }
}
