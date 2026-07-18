import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { Application, ApplicationStatus, Platform } from '../types'
import type { CalendarEvent } from '@/features/calendar/types'
import { formatLocalDate, getAutomaticDeadline, hasAutomaticDeadline } from '../deadlineUtils'
import { DocumentUploadSection, type DocumentDisplayItem } from './DocumentUploadSection'
import { JobDescriptionFields } from './JobDescriptionFields'

const PLATFORMS: Platform[] = ['LinkedIn', 'JobStreet', 'MyCareersFuture', 'Company Portal', 'Indeed', 'Other']
const STATUSES: ApplicationStatus[] = ['wishlist', 'applied', 'oa', 'interview', 'offer', 'rejected', 'ghosted']
const TODAY = toLocalDateValue(new Date().toISOString())

function toDateInputValue(value?: string) {
  return value?.slice(0, 10) ?? ''
}

// Submit payload: the application fields plus, when `enableJobAndDocuments` is on,
// the files to upload and the JD to analyze once the application has been created.
export type AddApplicationSubmit = Omit<Application, 'id' | 'createdAt'> & {
  documents?: File[]
  jobDescription?: string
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
}: Props) {
  const [company, setCompany]   = useState(prefill?.company ?? '')
  const [role, setRole]         = useState(prefill?.role ?? '')
  const [platform, setPlatform] = useState<Platform>(prefill?.platform ?? 'LinkedIn')
  const [status, setStatus]     = useState<ApplicationStatus>(prefill?.status ?? 'wishlist')
  const [deadline, setDeadline] = useState(toDateInputValue(prefill?.deadline))
  const [url, setUrl]           = useState(prefill?.url ?? '')
  const [notes, setNotes]       = useState(prefill?.notes ?? '')
  const [error, setError]       = useState('')
  const [submitting, setSubmitting] = useState(false)
  // Files chosen before the application exists. Held locally with object-URL
  // previews and uploaded by the parent once the application is created.
  const [pendingDocs, setPendingDocs] = useState<{ id: string; file: File; url: string }[]>([])
  const [jobDescription, setJobDescription] = useState(prefill?.jobDescription ?? '')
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
  const canSelectPastDeadline = allowPastGhostedDeadline && status === 'ghosted'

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
    if (status === 'interview' && interviewDate && interviewDate < TODAY) {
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
      deadline < TODAY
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
          ? { documents: pendingDocs.map((d) => d.file), jobDescription: jobDescription.trim() }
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
    <div className="bg-card border border-border rounded-2xl p-5 max-w-lg w-full max-h-[90vh] overflow-y-auto">
      <h2 className="text-base font-semibold mb-4">{title}</h2>

      <div className="grid grid-cols-2 gap-3 mb-3">
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Company *</label>
          <input
            className="w-full border border-input bg-card text-foreground rounded-lg px-3 py-2 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
            value={company}
            onChange={e => setCompany(e.target.value)}
            placeholder="e.g. Grab"
          />
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Role *</label>
          <input
            className="w-full border border-input bg-card text-foreground rounded-lg px-3 py-2 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
            value={role}
            onChange={e => setRole(e.target.value)}
            placeholder="e.g. SWE Intern"
          />
        </div>
      </div>

      <div className="mb-3">
        <label className="text-xs text-muted-foreground mb-1 block">Platform</label>
        <select
          className="w-full border border-input bg-card text-foreground rounded-lg px-3 py-2 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
          value={platform}
          onChange={e => setPlatform(e.target.value as Platform)}
        >
          {PLATFORMS.map(p => <option key={p}>{p}</option>)}
        </select>
      </div>

      <div className="mb-3">
        <label className="text-xs text-muted-foreground mb-1 block">Status</label>
        <div className="flex flex-wrap gap-2">
          {STATUSES.map(s => (
            <button
              type="button"
              key={s}
              onClick={() => setStatus(s)}
              className={`px-3 py-1 rounded-full text-xs border transition-colors ${
                status === s
                  ? 'bg-primary/10 border-primary/50 text-primary font-medium'
                  : 'border-border text-muted-foreground hover:bg-accent'
              }`}
            >
              {s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <div className={`grid gap-3 mb-3 ${status === 'interview' ? '' : 'grid-cols-2'}`}>
        {status !== 'interview' && !hasAutomaticDeadline(status) && (
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">
              {status === 'oa' ? 'OA deadline *' : 'Deadline'}
            </label>
            <input
              type="date"
              min={canSelectPastDeadline ? undefined : TODAY}
              className="w-full border border-input bg-card text-foreground rounded-lg px-3 py-2 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
              value={deadline}
              onChange={e => setDeadline(e.target.value)}
            />
          </div>
        )}
        {hasAutomaticDeadline(status) && (
          <div className="rounded-lg border border-border bg-muted px-3 py-2">
            <span className="block text-xs font-medium text-muted-foreground">
              {deadline
                ? 'Application closing deadline'
                : 'No application closing deadline'}
            </span>
            <span className="text-[11px] text-muted-foreground/70">
              {deadline
                ? formatLocalDate(deadline)
                : 'Saved without a deadline.'}
            </span>
          </div>
        )}
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Listing URL</label>
          <input
            className="w-full border border-input bg-card text-foreground rounded-lg px-3 py-2 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
            value={url}
            onChange={e => setUrl(e.target.value)}
            placeholder="https://..."
          />
        </div>
      </div>

      <div className="mb-4">
        <label className="text-xs text-muted-foreground mb-1 block">Notes</label>
        <textarea
          className="w-full border border-input bg-card text-foreground rounded-lg px-3 py-2 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/20 resize-none"
          rows={3}
          value={notes}
          onChange={e => setNotes(e.target.value)}
          placeholder="Anything worth noting..."
        />
      </div>

      {enableInterviewScheduling && status === 'interview' && (
        <div className="mb-4 rounded-xl border border-status-interview-badge bg-status-interview-soft p-3">
          <p className="mb-2 text-xs font-semibold text-status-interview">Interview timing</p>
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">Interview date</span>
            <input
              type="date"
              min={TODAY}
              value={interviewDate}
              onChange={(e) => setInterviewDate(e.target.value)}
              className="w-full rounded-lg border border-input bg-card text-foreground px-3 py-2 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
            />
          </label>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label>
              <span className="mb-1 block text-xs text-muted-foreground">Start time</span>
              <input
                type="time"
                value={interviewTime}
                onChange={(e) => setInterviewTime(e.target.value)}
                className="w-full rounded-lg border border-input bg-card text-foreground px-3 py-2 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
              />
            </label>
            <label>
              <span className="mb-1 block text-xs text-muted-foreground">End time</span>
              <input
                type="time"
                value={interviewEndTime}
                onChange={(e) => setInterviewEndTime(e.target.value)}
                className="w-full rounded-lg border border-input bg-card text-foreground px-3 py-2 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
              />
            </label>
          </div>
          <label className="mt-3 block">
            <span className="mb-1 block text-xs text-muted-foreground">Interview notes</span>
            <input
              value={interviewNotes}
              onChange={(e) => setInterviewNotes(e.target.value)}
              placeholder="Meeting link or preparation note"
              className="w-full rounded-lg border border-input bg-card text-foreground px-3 py-2 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
            />
          </label>

          <p className={`mt-3 text-[11px] ${googleWillCheck ? 'text-status-offer' : 'text-status-oa'}`}>
            {googleWillCheck
              ? '✓ Google connected — clashes with your calendar will be flagged'
              : '⚠ Google not connected — only your in-app events are checked'}
          </p>
        </div>
      )}

      {enableJobAndDocuments && (
        <>
          <div className="mb-4">
            <label className="text-xs text-muted-foreground mb-1 block">
              Job description <span className="text-muted-foreground/70">(optional — for AI analysis)</span>
            </label>
            <JobDescriptionFields
              jobDescription={jobDescription}
              onJobDescriptionChange={setJobDescription}
              showUrl={false}
              rows={5}
              disabled={submitting}
            />
            <p className="text-[11px] text-muted-foreground/70 mt-1">
              Paste the full posting to auto-analyze it after saving. Uses the Listing URL above as the source.
            </p>
          </div>

          <div className="mb-4">
            <DocumentUploadSection
              documents={docItems}
              onAddDocuments={handleAddFiles}
              onRemove={handleRemoveFile}
            />
          </div>
        </>
      )}

      {error && <p className="text-xs text-destructive mb-3">{error}</p>}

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
