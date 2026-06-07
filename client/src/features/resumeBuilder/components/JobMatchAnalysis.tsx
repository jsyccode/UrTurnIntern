import type { MatchAnalysis } from '@/features/resumeBuilder/types'

interface JobMatchAnalysisProps {
  analysis: MatchAnalysis | null
  loading: boolean
}

export function JobMatchAnalysis({ analysis, loading }: JobMatchAnalysisProps) {
  if (loading) return <div className="p-4 text-sm text-gray-500">Analyzing match…</div>
  if (!analysis) return <div className="p-4 text-sm text-gray-600">No match analysis yet.</div>

  return (
    <div className="p-4 space-y-5 bg-gray-50 rounded">
      <div>
        <p className="text-xs text-gray-500 mb-1">Application fit score</p>
        <div className="flex items-center gap-3">
          <div className="text-3xl font-bold text-blue-600">{analysis.overallMatchScore}%</div>
          <div className="flex-1 bg-gray-200 h-2.5 rounded-full overflow-hidden">
            <div className="bg-blue-600 h-full" style={{ width: `${analysis.overallMatchScore}%` }} />
          </div>
        </div>
      </div>

      {analysis.strongMatches.length > 0 && (
        <div>
          <h4 className="font-semibold text-green-700 text-sm mb-1">Strong matches</h4>
          <ul className="text-sm space-y-0.5">
            {analysis.strongMatches.slice(0, 6).map((m, i) => (
              <li key={i}><span className="text-green-600">✓</span> {m}</li>
            ))}
          </ul>
        </div>
      )}

      {analysis.missingSignals.length > 0 && (
        <div>
          <h4 className="font-semibold text-red-700 text-sm mb-1">Missing signals</h4>
          <ul className="text-sm space-y-0.5">
            {analysis.missingSignals.slice(0, 6).map((m, i) => (
              <li key={i}><span className="text-red-600">✗</span> {m}</li>
            ))}
          </ul>
        </div>
      )}

      {analysis.recommendedActions.length > 0 && (
        <div>
          <h4 className="font-semibold text-sm mb-1">Recommended actions</h4>
          <ul className="text-sm space-y-1">
            {analysis.recommendedActions.map((a, i) => (
              <li key={i} className="flex gap-2"><span className="text-blue-600">→</span><span>{a}</span></li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
