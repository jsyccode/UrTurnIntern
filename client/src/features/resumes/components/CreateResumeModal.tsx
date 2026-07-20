import { useId, useState } from 'react'
import type { CreateResumeRequest, ResumeJson } from '@/features/resumes/types'
import { createEmptyResume } from '@/features/resumes/types'
import { parseResume } from '@/features/resumes/hooks/useResume'
import { Button } from '@/components/ui/button'

interface CreateResumeModalProps {
  accessToken: string
  onClose: () => void
  onCreate: (input: CreateResumeRequest) => Promise<void> | void
}

export function CreateResumeModal({ accessToken, onClose, onCreate }: CreateResumeModalProps) {
  const [title, setTitle] = useState('')
  const [fullName, setFullName] = useState('')
  const [submitting, setSubmitting] = useState(false)
  // When a resume file is dropped, we parse it and create the resume populated
  // from it instead of an empty one.
  const [parsed, setParsed] = useState<ResumeJson | null>(null)
  const [fileName, setFileName] = useState<string | null>(null)
  const [parsing, setParsing] = useState(false)
  const [parseError, setParseError] = useState<string | null>(null)
  const inputId = useId()

  async function handleFile(files: FileList | null) {
    const file = files?.[0]
    if (!file) return
    setParsing(true)
    setParseError(null)
    try {
      const resumeJson = await parseResume([file], accessToken)
      setParsed(resumeJson)
      setFileName(file.name)
      // Pre-fill the title from the parsed name if the user hasn't typed one.
      if (!title.trim() && resumeJson.contact.fullName) {
        setTitle(`${resumeJson.contact.fullName} — Resume`)
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Failed to parse the file')
    } finally {
      setParsing(false)
    }
  }

  function clearParsed() {
    setParsed(null)
    setFileName(null)
    setParseError(null)
  }

  async function handleCreate() {
    if (!title.trim()) return
    setSubmitting(true)
    try {
      await onCreate({
        title: title.trim(),
        resumeJson: parsed ?? createEmptyResume(fullName.trim()),
      })
      onClose()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-10 p-4">
      <div className="bg-app-panel rounded-2xl border border-app-border p-6 max-w-md w-full">
        <h2 className="text-lg font-semibold mb-4">Create new resume</h2>

        <label className="block text-xs font-medium text-app-muted mb-1">Resume title</label>
        <input
          type="text"
          placeholder="e.g. Master Resume 2026"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="w-full border border-app-border rounded-lg px-3 py-2 mb-3 text-sm"
        />

        {/* Drag-and-drop upload: parse an existing resume into the new one. */}
        <label className="block text-xs font-medium text-app-muted mb-1">
          Import from a resume <span className="text-app-faint">(optional — PDF)</span>
        </label>
        <input
          id={inputId}
          type="file"
          accept="application/pdf,text/plain"
          className="hidden"
          onChange={(e) => {
            void handleFile(e.target.files)
            e.target.value = ''
          }}
        />
        {parsed ? (
          <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-400/10 px-3 py-2">
            <span className="text-xs text-app-success truncate">
              Parsed “{fileName}” — review &amp; edit after creating.
            </span>
            <Button type="button" variant="ghost" onClick={clearParsed} className="h-auto w-auto text-xs text-app-muted hover:text-red-600 shrink-0">
              Clear
            </Button>
          </div>
        ) : (
          <label
            htmlFor={inputId}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              void handleFile(e.dataTransfer.files)
            }}
            className="mb-3 block rounded-lg border border-dashed border-app-border px-3 py-4 text-center text-xs text-app-muted hover:border-emerald-300 hover:bg-app-bg cursor-pointer"
          >
            {parsing ? 'Parsing…' : 'Drop a PDF resume here or browse'}
          </label>
        )}
        {parseError && <p className="mb-3 text-xs text-red-600">{parseError}</p>}

        {/* Manual name only matters when not importing a file. */}
        {!parsed && (
          <>
            <label className="block text-xs font-medium text-app-muted mb-1">Full name (optional)</label>
            <input
              type="text"
              placeholder="Your name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full border border-app-border rounded-lg px-3 py-2 mb-4 text-sm"
            />
          </>
        )}

        <div className="flex gap-2 justify-end">
          <Button variant="outline" onClick={onClose} disabled={submitting || parsing}>
            Cancel
          </Button>
          <Button onClick={handleCreate} disabled={!title.trim() || submitting || parsing}>
            {submitting ? 'Creating…' : 'Create'}
          </Button>
        </div>
      </div>
    </div>
  )
}
