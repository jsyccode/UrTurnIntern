import { useState } from 'react'
import { useJobContext } from '@/features/applications/hooks/useJobContext'
import { Button } from '@/components/ui/button'
import { JobDescriptionFields } from './JobDescriptionFields'

interface ApplicationJobContextTabProps {
  applicationId: string
  accessToken: string
  // True while a background analysis (started from the Add page) is still running
  // for this application. Bump `reloadKey` when it finishes so this tab refetches.
  pendingAnalysis?: boolean
  reloadKey?: number
  initialSourceUrl?: string
  initialJobDescription?: string
}

export function ApplicationJobContextTab({
  applicationId,
  accessToken,
  pendingAnalysis = false,
  reloadKey = 0,
  initialSourceUrl = '',
  initialJobDescription = '',
}: ApplicationJobContextTabProps) {
  const { jobContext, loading, analyzing, error, analyzeJob } = useJobContext(
    applicationId,
    accessToken,
    reloadKey
  )
  const [sourceUrl, setSourceUrl] = useState(initialSourceUrl)
  const [jobDescription, setJobDescription] = useState(initialJobDescription)
  // When a job context already exists, the input form is hidden until the user
  // chooses to edit. Entering edit mode pre-fills the fields with what's saved.
  const [editing, setEditing] = useState(false)

  function startEditing() {
    setSourceUrl(jobContext?.sourceUrl ?? initialSourceUrl)
    setJobDescription(jobContext?.sourceText ?? initialJobDescription)
    setEditing(true)
  }

  async function handleAnalyze() {
    await analyzeJob({ sourceUrl: sourceUrl.trim() || null, pastedJobDescription: jobDescription })
    setEditing(false)
  }

  if (loading) return <div className="text-sm text-gray-500">Loading job context…</div>

  // A background analysis from the Add page is still running and nothing is saved
  // yet — show progress instead of the empty paste form.
  if (!jobContext && pendingAnalysis && !editing) {
    return (
      <div className="flex items-center gap-2 text-sm text-gray-600 py-2">
        <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-gray-300 border-t-blue-600" />
        Analyzing the job description… this can take a moment. You can close this and check back.
      </div>
    )
  }

  // Show the editor when there's nothing yet, or the user opted to edit.
  const showEditor = !jobContext || jobContext.status !== 'ready' || editing

  return (
    <div className="space-y-4 text-sm">
      {error && <div className="p-2 bg-red-50 text-red-700 rounded text-xs">{error}</div>}

      {showEditor ? (
        <>
          <JobDescriptionFields
            jobDescription={jobDescription}
            onJobDescriptionChange={setJobDescription}
            sourceUrl={sourceUrl}
            onSourceUrlChange={setSourceUrl}
            disabled={analyzing}
          />
          <div className="flex gap-2">
            <Button onClick={handleAnalyze} disabled={jobDescription.trim().length < 50 || analyzing}>
              {analyzing ? 'Analyzing…' : jobContext ? 'Re-analyze' : 'Analyze job'}
            </Button>
            {jobContext && (
              <Button variant="outline" onClick={() => setEditing(false)} disabled={analyzing}>
                Cancel
              </Button>
            )}
          </div>
          {jobDescription.trim().length < 50 && (
            <p className="text-[11px] text-gray-400">Paste at least 50 characters to analyze.</p>
          )}
        </>
      ) : (
        <>
          <div className="bg-blue-50 p-3 rounded">
            <p className="text-xs text-gray-500 mb-1">Role summary</p>
            <p className="font-medium">{jobContext.contextJson.roleSummary || '—'}</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-xs text-gray-500">Category</p>
              <p className="font-medium">{jobContext.contextJson.roleCategory}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Seniority</p>
              <p className="font-medium">{jobContext.contextJson.seniority}</p>
            </div>
          </div>
          <div>
            <p className="text-xs text-gray-500 mb-1">Critical requirements</p>
            <div className="flex flex-wrap gap-1.5">
              {jobContext.contextJson.requiredSkills.map((s, i) => (
                <span key={i} className="bg-red-100 text-red-800 px-2 py-0.5 rounded text-xs">{s.label}</span>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs text-gray-500 mb-1">Preferred requirements</p>
            <div className="flex flex-wrap gap-1.5">
              {jobContext.contextJson.preferredSkills.map((s, i) => (
                <span key={i} className="bg-yellow-100 text-yellow-800 px-2 py-0.5 rounded text-xs">{s.label}</span>
              ))}
            </div>
          </div>
          {jobContext.contextJson.warnings.length > 0 && (
            <div className="bg-yellow-50 border-l-4 border-yellow-400 p-2">
              <p className="text-xs font-medium text-yellow-800 mb-1">Warnings</p>
              <ul className="text-xs text-yellow-700 list-disc pl-4">
                {jobContext.contextJson.warnings.map((w, i) => <li key={i}>{w}</li>)}
              </ul>
            </div>
          )}
          <Button variant="outline" size="sm" onClick={startEditing}>
            Edit / Re-analyze
          </Button>
        </>
      )}
    </div>
  )
}
