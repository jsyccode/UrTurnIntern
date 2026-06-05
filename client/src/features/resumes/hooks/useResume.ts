import { useCallback, useEffect, useState } from 'react'
import { api, apiUpload } from '@/lib/api'
import type { ResumeDto, ResumeJson, UpdateResumeRequest } from '@/features/resumes/types'

// Plain function (no hook) so the resume editor can parse an uploaded file
// without a dedicated hook. Reuses apiUpload (FormData under the `files` field,
// matching the server's upload.array("files")).
export async function parseResume(files: File[], accessToken: string): Promise<ResumeJson> {
  const data = await apiUpload<{ resumeJson: ResumeJson }>('/api/resumes/parse', {
    files,
    accessToken,
  })
  return data.resumeJson
}

// Hook: loads a single resume (GET /api/resumes/:id) and exposes save (PATCH).
// Async-load effect (lint-safe, mirrors useDocuments/useJobContext).
export function useResume(resumeId: string | null, accessToken: string | null) {
  const [resume, setResume] = useState<ResumeDto | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!accessToken || !resumeId) return
    let active = true
    const load = async () => {
      setLoading(true)
      setError(null)
      try {
        const data = await api<{ resume: ResumeDto }>(`/api/resumes/${resumeId}`, { accessToken })
        if (active) setResume(data.resume)
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load resume')
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [resumeId, accessToken])

  const save = useCallback(
    async (patch: UpdateResumeRequest) => {
      if (!accessToken || !resumeId) throw new Error('Not authenticated')
      setSaving(true)
      setError(null)
      try {
        const data = await api<{ resume: ResumeDto }>(`/api/resumes/${resumeId}`, {
          method: 'PATCH',
          accessToken,
          body: patch,
        })
        setResume(data.resume)
        return data.resume
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to save resume')
        throw err
      } finally {
        setSaving(false)
      }
    },
    [resumeId, accessToken]
  )

  return { resume, loading, saving, error, save }
}
