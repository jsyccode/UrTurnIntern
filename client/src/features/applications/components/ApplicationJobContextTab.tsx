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

  if (loading) return <div className="text-sm text-muted-foreground">Loading job context…</div>

  // A background analysis from the Add page is still running and nothing is saved
  // yet — show progress instead of the empty paste form.
  if (!jobContext && pendingAnalysis && !editing) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
        <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-muted border-t-primary" />
        Analyzing the job description… this can take a moment. You can close this and check back.
      </div>
    )
  }

  // Show the editor when there's nothing yet, or the user opted to edit.
  const showEditor = !jobContext || jobContext.status !== 'ready' || editing

  return (
    <div className="space-y-4 text-sm">
      {error && <div className="p-2 bg-destructive/10 text-destructive rounded text-xs">{error}</div>}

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
            <p className="text-[11px] text-muted-foreground/70">Paste at least 50 characters to analyze.</p>
          )}
        </>
      ) : (
        <>
          <div className="bg-primary/[0.07] p-3 rounded">
            <p className="text-xs text-muted-foreground mb-1">Role summary</p>
            <p className="font-medium">{jobContext.contextJson.roleSummary || '—'}</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="text-xs text-muted-foreground">Category</p>
              <p className="font-medium">{jobContext.contextJson.roleCategory}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Seniority</p>
              <p className="font-medium">{jobContext.contextJson.seniority}</p>
            </div>
          </div>
          <div>
            <p className="text-xs text-muted-foreground mb-1">Critical requirements</p>
            <div className="flex flex-wrap gap-1.5">
              {jobContext.contextJson.requiredSkills.map((s, i) => (
                <span key={i} className="bg-primary/10 text-primary px-2 py-0.5 rounded text-xs">{s.label}</span>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs text-muted-foreground mb-1">Preferred requirements</p>
            <div className="flex flex-wrap gap-1.5">
              {jobContext.contextJson.preferredSkills.map((s, i) => (
                <span key={i} className="bg-muted text-muted-foreground px-2 py-0.5 rounded text-xs">{s.label}</span>
              ))}
            </div>
          </div>
          {jobContext.contextJson.warnings.length > 0 && (
            <div className="bg-status-oa-soft border-l-4 border-status-oa p-2">
              <p className="text-xs font-medium text-status-oa mb-1">Warnings</p>
              <ul className="text-xs text-status-oa list-disc pl-4">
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
