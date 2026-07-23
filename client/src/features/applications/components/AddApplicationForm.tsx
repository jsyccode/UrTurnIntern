import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { Application, ApplicationStatus, Platform } from '../types'
import type { CalendarEvent } from '@/features/calendar/types'
import { formatLocalDate, getAutomaticDeadline, hasAutomaticDeadline } from '../deadlineUtils'
import { DocumentUploadSection, type DocumentDisplayItem } from './DocumentUploadSection'
import { JobDescriptionFields } from './JobDescriptionFields'
import { useResumes } from '@/features/resumes/hooks/useResumes'
import {
  APPLICATION_PLATFORMS,
  APPLICATION_STATUS_ORDER,
  formatApplicationStatus,
} from '@/features/applications/uiOptions'

const fieldClass = 'w-full border border-app-border rounded-lg px-3 py-2 text-sm outline-none focus:border-app-accent'

function toDateInputValue(value?: string) {
  return value?.slice(0, 10) ?? ''
}

// Submit payload: the application fields plus, when `enableJobAndDocuments` is on,
// the files to upload and the JD to analyze once the application has been created.
export type AddApplicationSubmit = Omit<Application, 'id' | 'createdAt'> & {
  documents?: File[]
  jobDescription?: string
  resumeId?: string | null
  interviewSchedule?: {
    startsAt: string
    endsAt?: string
    description?: string
  }
}

interface Props {
  onSubmit?: (data: AddApplicationSubmit) => void | Promise<void>
  onCancel?: () => void
  prefill?: Partial<Application> & { jobDescription?: string }
  title?: string
  submitLabel?: string
  // When true, show the document drop zone + JD textarea (Add page only). The
  // Edit usage leaves this off since the detail panel already covers both.
  enableJobAndDocuments?: boolean
  enableInterviewScheduling?: boolean
  interviewEvent?: CalendarEvent
  allowPastGhostedDeadline?: boolean
  // Whether a conflict check will consult Google (connected + healthy). Shows a
  // live hint next to the interview time so the user knows what's being checked.
  googleWillCheck?: boolean
  // Needed to list the résumé library for the (Add-only) résumé picker.
  accessToken?: string | null
}

export function AddApplicationForm({
  onSubmit,
  onCancel,
  prefill,
  title = 'Add application',
  submitLabel = 'Save application',
  enableJobAndDocuments = false,
  enableInterviewScheduling = false,
  interviewEvent,
  allowPastGhostedDeadline = false,
  googleWillCheck = false,
  accessToken = null,
}: Props) {
  const [company, setCompany]   = useState(prefill?.company ?? '')
  const [role, setRole]         = useState(prefill?.role ?? '')
  const [platform, setPlatform] = useState<Platform>(prefill?.platform ?? 'LinkedIn')
  const [status, setStatus]     = useState<ApplicationStatus>(prefill?.status ?? 'wishlist')
  const [deadline, setDeadline] = useState(toDateInputValue(prefill?.deadline))
  const [url, setUrl]           = useState(prefill?.url ?? '')
  const [notes, setNotes]       = useState(prefill?.notes ?? '')
  const [error, setError]       = useState('')
  const errorRef = useRef<HTMLParagraphElement>(null)
  const [submitting, setSubmitting] = useState(false)
  const [pendingDocs, setPendingDocs] = useState<{ id: string; file: File; url: string }[]>([])
  const [jobDescription, setJobDescription] = useState(prefill?.jobDescription ?? '')
  const [resumeId, setResumeId] = useState<string | null>(null)
  const { resumes } = useResumes(enableJobAndDocuments ? accessToken : null)
  const [interviewDate, setInterviewDate] = useState(
    toLocalDateValue(interviewEvent?.startsAt)
  )
  const [interviewTime, setInterviewTime] = useState(
    toLocalTimeValue(interviewEvent?.startsAt)
  )
  const [interviewEndTime, setInterviewEndTime] = useState(
    toLocalTimeValue(interviewEvent?.endsAt ?? undefined)
  )
  const [interviewNotes, setInterviewNotes] = useState(interviewEvent?.description ?? '')
  const today = toLocalDateValue(new Date().toISOString())
  const canSelectPastDeadline = allowPastGhostedDeadline && status === 'ghosted'

  // The form can scroll (job description + documents push the error well below
  // the fold), so a validation failure needs to pull the message into view —
  // otherwise clicking Save appears to silently do nothing.
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [error])

  function handleAddFiles(files: FileList) {
    const added = Array.from(files).map((file, i) => ({
      id: `${Date.now()}-${i}-${file.name}`,
      file,
      url: URL.createObjectURL(file),
    }))
    setPendingDocs((prev) => [...prev, ...added])
  }

  function handleRemoveFile(id: string) {
    setPendingDocs((prev) => {
      const found = prev.find((d) => d.id === id)
      if (found) URL.revokeObjectURL(found.url)
      return prev.filter((d) => d.id !== id)
    })
  }

  const docItems: DocumentDisplayItem[] = pendingDocs.map((d) => ({
    id: d.id,
    name: d.file.name,
    type: d.file.type,
    url: d.url,
    kind: 'other',
  }))

  async function handleSubmit() {
    if (!company.trim() || !role.trim()) {
      setError('Company and role are required.')
      return
    }
    if (
      enableInterviewScheduling &&
      status === 'interview' &&
      Boolean(interviewDate) !== Boolean(interviewTime)
    ) {
      setError('Enter both the interview date and start time.')
      return
    }
    if (status === 'interview' && interviewDate && interviewDate < today) {
      setError('Interview date cannot be in the past.')
      return
    }
    if (status === 'interview' && interviewEndTime && interviewTime && interviewEndTime <= interviewTime) {
      setError('Interview end time must be after the start time.')
      return
    }
    if (status === 'oa' && !deadline) {
      setError('Online assessment deadline is required.')
      return
    }
    if (
      status !== 'interview' &&
      !hasAutomaticDeadline(status) &&
      !canSelectPastDeadline &&
      deadline &&
      deadline < today
    ) {
      setError('Deadline cannot be in the past.')
      return
    }

    setError('')
    setSubmitting(true)
    try {
      const automaticDeadline = getAutomaticDeadline(status)
      const finalDeadline = status === 'interview'
        ? undefined
        : automaticDeadline && prefill?.status && prefill.status !== status
          ? automaticDeadline
          : status === 'oa'
            ? deadline
            : deadline || undefined
      await onSubmit?.({
        company: company.trim(),
        role: role.trim(),
        platform,
        status,
        deadline: finalDeadline,
        url: url.trim(),
        notes: notes.trim(),
        ...(enableJobAndDocuments
          ? { documents: pendingDocs.map((d) => d.file), jobDescription: jobDescription.trim(), resumeId }
          : {}),
        ...(enableInterviewScheduling && status === 'interview' && interviewDate && interviewTime
          ? {
              interviewSchedule: {
                startsAt: new Date(`${interviewDate}T${interviewTime}`).toISOString(),
                endsAt: interviewEndTime
                  ? new Date(`${interviewDate}T${interviewEndTime}`).toISOString()
                  : undefined,
                description: interviewNotes.trim() || undefined,
              },
            }
          : {}),
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="bg-app-panel border border-app-border rounded-2xl p-5 max-w-lg w-full max-h-[90vh] overflow-y-auto">
      <h2 className="text-base font-semibold mb-4">{title}</h2>

      <div className="grid grid-cols-2 gap-3 mb-3">
        <div>
          <label className="text-xs text-app-muted mb-1 block">Company *</label>
          <input
            className={fieldClass}
            value={company}
            onChange={e => setCompany(e.target.value)}
            placeholder="e.g. Grab"
          />
        </div>
        <div>
          <label className="text-xs text-app-muted mb-1 block">Role *</label>
          <input
            className={fieldClass}
            value={role}
            onChange={e => setRole(e.target.value)}
            placeholder="e.g. SWE Intern"
          />
        </div>
      </div>

      <div className="mb-3">
        <label className="text-xs text-app-muted mb-1 block">Platform</label>
        <select
          className={fieldClass}
          value={platform}
          onChange={e => setPlatform(e.target.value as Platform)}
        >
          {APPLICATION_PLATFORMS.map((p) => <option key={p}>{p}</option>)}
        </select>
      </div>

      <div className="mb-3">
        <label className="text-xs text-app-muted mb-1 block">Status</label>
        <div className="flex flex-wrap gap-2">
          {APPLICATION_STATUS_ORDER.map((s) => (
            <Button
              type="button"
              variant="ghost"
              key={s}
              onClick={() => setStatus(s)}
              className={`h-auto w-auto px-3 py-1 rounded-full text-xs border transition-colors ${
                status === s
                  ? 'bg-app-accent-soft border-app-accent text-app-accent-strong font-medium'
                  : 'border-app-border text-app-muted hover:bg-app-bg'
              }`}
            >
              {formatApplicationStatus(s)}
            </Button>
          ))}
        </div>
      </div>

      <div className={`grid gap-3 mb-3 ${status === 'interview' ? '' : 'grid-cols-2'}`}>
        {status !== 'interview' && !hasAutomaticDeadline(status) && (
          <div>
            <label className="text-xs text-app-muted mb-1 block">
              {status === 'oa' ? 'OA deadline *' : 'Deadline'}
            </label>
            <input
              type="date"
              min={canSelectPastDeadline ? undefined : today}
              className={fieldClass}
              value={deadline}
              onChange={e => setDeadline(e.target.value)}
            />
          </div>
        )}
        {hasAutomaticDeadline(status) && (
          <div className="rounded-lg border border-app-border bg-app-bg px-3 py-2">
            <span className="block text-xs font-medium text-app-muted">
              {deadline
                ? 'Application closing deadline'
                : 'No application closing deadline'}
            </span>
            <span className="text-[11px] text-app-faint">
              {deadline
                ? formatLocalDate(deadline)
                : 'Saved without a deadline.'}
            </span>
          </div>
        )}
        <div>
          <label className="text-xs text-app-muted mb-1 block">Listing URL</label>
          <input
            className={fieldClass}
            value={url}
            onChange={e => setUrl(e.target.value)}
            placeholder="https://..."
          />
        </div>
      </div>

      <div className="mb-4">
        <label className="text-xs text-app-muted mb-1 block">Notes</label>
        <textarea
          className={`${fieldClass} resize-none`}
          rows={3}
          value={notes}
          onChange={e => setNotes(e.target.value)}
          placeholder="Anything worth noting..."
        />
      </div>

      {enableInterviewScheduling && status === 'interview' && (
        <div className="mb-4 rounded-xl border border-app-accent-strong/20 bg-app-accent-soft p-3">
          <p className="mb-2 text-xs font-semibold text-app-accent-strong">Interview timing</p>
          <label className="block">
            <span className="mb-1 block text-xs text-app-muted">Interview date</span>
            <input
              type="date"
              min={canSelectPastDeadline ? undefined : today}
              value={interviewDate}
              onChange={(e) => setInterviewDate(e.target.value)}
              className={fieldClass}
            />
          </label>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label>
              <span className="mb-1 block text-xs text-app-muted">Start time</span>
              <input
                type="time"
                value={interviewTime}
                onChange={(e) => setInterviewTime(e.target.value)}
                className={fieldClass}
              />
            </label>
            <label>
              <span className="mb-1 block text-xs text-app-muted">End time</span>
              <input
                type="time"
                value={interviewEndTime}
                onChange={(e) => setInterviewEndTime(e.target.value)}
                className={fieldClass}
              />
            </label>
          </div>
          <label className="mt-3 block">
            <span className="mb-1 block text-xs text-app-muted">Interview notes</span>
            <input
              value={interviewNotes}
              onChange={(e) => setInterviewNotes(e.target.value)}
              placeholder="Meeting link or preparation note"
              className={fieldClass}
            />
          </label>

          <p className={`mt-3 text-[11px] ${googleWillCheck ? 'text-app-success' : 'text-app-warning'}`}>
            {googleWillCheck
              ? '✓ Google connected — clashes with your calendar will be flagged'
              : '⚠ Google not connected — only your in-app events are checked'}
          </p>
        </div>
      )}

      {enableJobAndDocuments && (
        <>
          <div className="mb-4">
            <label className="text-xs text-app-muted mb-1 block">
              Job description <span className="text-app-faint">(optional — for AI analysis)</span>
            </label>
            <JobDescriptionFields
              jobDescription={jobDescription}
              onJobDescriptionChange={setJobDescription}
              showUrl={false}
              rows={5}
              disabled={submitting}
            />
            <p className="text-[11px] text-app-faint mt-1">
              Paste the full posting to auto-analyze it after saving. Uses the Listing URL above as the source.
            </p>
          </div>

          {resumes.length > 0 && (
            <div className="mb-4">
              <label className="text-xs text-app-muted mb-1 block">
                Resume <span className="text-app-faint">(optional — from your library)</span>
              </label>
              <select
                className={fieldClass}
                value={resumeId ?? ''}
                onChange={(e) => setResumeId(e.target.value || null)}
              >
                <option value="">No resume selected</option>
                {resumes.map((r) => (
                  <option key={r.id} value={r.id}>{r.title}</option>
                ))}
              </select>
            </div>
          )}

          <div className="mb-4">
            <DocumentUploadSection
              documents={docItems}
              onAddDocuments={handleAddFiles}
              onRemove={handleRemoveFile}
            />
          </div>
        </>
      )}

      {error && <p ref={errorRef} className="text-xs text-app-danger mb-3">{error}</p>}

      <div className="flex justify-between">
        <Button variant="outline" onClick={onCancel} disabled={submitting}>Cancel</Button>
        <Button onClick={handleSubmit} disabled={submitting}>
          {submitting ? 'Saving…' : submitLabel}
        </Button>
      </div>
    </div>
  )
}

function toLocalDateValue(iso?: string) {
  if (!iso) return ''
  const date = new Date(iso)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function toLocalTimeValue(iso?: string) {
  if (!iso) return ''
  const date = new Date(iso)
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${hours}:${minutes}`
}
