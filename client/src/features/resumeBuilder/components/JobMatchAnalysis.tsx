import { Check, Lightbulb, SearchX } from 'lucide-react'
import type { MatchAnalysis } from '@/features/resumeBuilder/types'
import { AnimatedCircularProgress } from '@/components/ui/animated-circular-progress'

interface JobMatchAnalysisProps {
  analysis: MatchAnalysis | null
  loading: boolean
}

export function JobMatchAnalysis({ analysis, loading }: JobMatchAnalysisProps) {
  if (loading) return <div className="p-4 text-sm text-app-muted">Analyzing match…</div>
  if (!analysis) return <div className="p-4 text-sm text-app-muted">No match analysis yet.</div>

  const score = Math.min(100, Math.max(0, analysis.overallMatchScore))

  return (
    <div className="space-y-4 rounded-2xl border border-app-border bg-app-bg/70 p-4">
      <div className="flex items-center gap-4 rounded-2xl border border-emerald-300/15 bg-[radial-gradient(circle_at_top_left,rgba(52,211,153,0.13),transparent_58%)] p-3">
        <AnimatedCircularProgress value={score} size={94} strokeWidth={7} />
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-app-faint">
            Application fit
          </p>
          <h3 className="mt-1 text-sm font-semibold text-app-ink">{fitLabel(score)}</h3>
          <p className="mt-1 text-xs leading-5 text-app-muted">
            Based on the skills and experience signals found in this resume and job context.
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-app-deep">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-[width] duration-700"
              style={{ width: `${score}%` }}
            />
          </div>
        </div>
      </div>

      {analysis.strongMatches.length > 0 && (
        <div>
          <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold text-app-success">
            <Check size={14} />
            Strong matches
          </h4>
          <ul className="space-y-1.5 text-xs text-app-body">
            {analysis.strongMatches.slice(0, 6).map((m, i) => (
              <li key={i} className="rounded-lg bg-emerald-300/7 px-2.5 py-2">{m}</li>
            ))}
          </ul>
        </div>
      )}

      {analysis.missingSignals.length > 0 && (
        <div>
          <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold text-app-warning">
            <SearchX size={14} />
            Missing signals
          </h4>
          <ul className="space-y-1.5 text-xs text-app-body">
            {analysis.missingSignals.slice(0, 6).map((m, i) => (
              <li key={i} className="rounded-lg bg-amber-300/7 px-2.5 py-2">{m}</li>
            ))}
          </ul>
        </div>
      )}

      {analysis.recommendedActions.length > 0 && (
        <div>
          <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold text-app-info">
            <Lightbulb size={14} />
            Recommended actions
          </h4>
          <ul className="space-y-2 text-xs">
            {analysis.recommendedActions.map((a, i) => (
              <li key={i} className="flex gap-2 rounded-lg border border-app-border/70 bg-app-panel/55 px-2.5 py-2 text-app-body">
                <span className="font-semibold text-cyan-300">{i + 1}</span>
                <span>{a}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function fitLabel(score: number) {
  if (score >= 80) return 'Strong alignment'
  if (score >= 60) return 'Promising foundation'
  if (score >= 40) return 'Some relevant signals'
  return 'Needs more alignment'
}
