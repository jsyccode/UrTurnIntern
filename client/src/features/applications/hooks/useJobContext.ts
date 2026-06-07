import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'
import type { JobContextDto } from '@/features/applications/jobContextTypes'

export type AnalyzeJobInput = { sourceUrl: string | null; pastedJobDescription: string }

// Plain function (no hook) so callers without a mounted hook — e.g. the
// "Add application" flow, which analyzes right after creating the app — can
// reuse the same request. The backend upserts on application_id, so this also
// powers re-analysis.
export async function analyzeJobContext(
  applicationId: string,
  input: AnalyzeJobInput,
  accessToken: string
): Promise<JobContextDto> {
  const data = await api<{ jobContext: JobContextDto }>(
    `/api/job-contexts/${applicationId}`,
    { method: 'POST', accessToken, body: input }
  )
  return data.jobContext
}

// `reloadToken` lets a caller force a re-fetch (e.g. when a background analysis
// finishes and an open tab should pick up the new job context). Bump it to refetch.
export function useJobContext(
  applicationId: string,
  accessToken: string | null,
  reloadToken = 0
) {
  const [jobContext, setJobContext] = useState<JobContextDto | null>(null)
  const [loading, setLoading] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!accessToken) return
    let active = true
    const load = async () => {
      setLoading(true)
      setError(null)
      try {
        const data = await api<{ jobContext: JobContextDto | null }>(
          `/api/job-contexts/${applicationId}`,
          { accessToken }
        )
        if (active) setJobContext(data.jobContext)
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load job context')
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [applicationId, accessToken, reloadToken])

  const analyzeJob = useCallback(
    async (input: AnalyzeJobInput) => {
      if (!accessToken) throw new Error('Not authenticated')
      setAnalyzing(true)
      setError(null)
      try {
        const jobContext = await analyzeJobContext(applicationId, input, accessToken)
        setJobContext(jobContext)
        return jobContext
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to analyze job')
        throw err
      } finally {
        setAnalyzing(false)
      }
    },
    [applicationId, accessToken]
  )

  return { jobContext, loading, analyzing, error, analyzeJob }
}
