import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api'

// Remaining free-tier AI actions for the current Pacific day, per model bucket (see the server's
// GET /api/ai/budget). "tailoring" = tailor-chat / résumé-parse / the match judge (they share one
// model bucket); "scoring" = JD parsing. Only "tailoring" is surfaced (by the tailor Send button).
export type AiBudget = {
  tailoring: { remaining: number; cap: number }
  scoring: { remaining: number; cap: number }
}

export function useAiBudget(accessToken: string | null) {
  const [budget, setBudget] = useState<AiBudget | null>(null)

  const refresh = useCallback(async () => {
    if (!accessToken) return
    try {
      setBudget(await api<AiBudget>('/api/ai/budget', { accessToken }))
    } catch {
      // The budget is a courtesy indicator — never surface its own fetch failure to the user.
    }
  }, [accessToken])

  useEffect(() => {
    void Promise.resolve().then(refresh)
  }, [refresh])

  return { budget, refresh }
}
