import { useId, useState } from 'react'
import type { CreateResumeRequest } from '@/features/resumes/types'
import { createEmptyResume } from '@/features/resumes/types'
import { Button } from '@/components/ui/button'

interface CreateResumeModalProps {
  onClose: () => void
  // Creates the resume immediately (empty, or with the given name) and, if a
  // file was picked, hands it off to the caller to parse in the background —
  // this call must resolve quickly so the modal never blocks on AI parsing.
  onCreate: (input: CreateResumeRequest, file: File | null) => Promise<void> | void
}

export function CreateResumeModal({ onClose, onCreate }: CreateResumeModalProps) {
  const [title, setTitle] = useState('')
  const [fullName, setFullName] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const inputId = useId()

  function handleFile(files: FileList | null) {
    const picked = files?.[0]
    if (!picked) return
    setFile(picked)
  }

  function clearFile() {
    setFile(null)
  }

  async function handleCreate() {
    if (!title.trim()) return
    setSubmitting(true)
    try {
      await onCreate({ title: title.trim(), resumeJson: createEmptyResume(fullName.trim()) }, file)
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

        {/* File is parsed in the background after creating, so this never blocks the modal. */}
        <label className="block text-xs font-medium text-app-muted mb-1">
          Import from a resume <span className="text-app-faint">(optional — PDF)</span>
        </label>
        <input
          id={inputId}
          type="file"
          accept="application/pdf,text/plain"
          className="hidden"
          onChange={(e) => {
            handleFile(e.target.files)
            e.target.value = ''
          }}
        />
        {file ? (
          <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-400/10 px-3 py-2">
            <span className="text-xs text-app-success truncate">
              “{file.name}” will be parsed in the background after creating.
            </span>
            <Button type="button" variant="ghost" onClick={clearFile} className="h-auto w-auto text-xs text-app-muted hover:text-red-600 shrink-0">
              Clear
            </Button>
          </div>
        ) : (
          <label
            htmlFor={inputId}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              handleFile(e.dataTransfer.files)
            }}
            className="mb-3 block rounded-lg border border-dashed border-app-border px-3 py-4 text-center text-xs text-app-muted hover:border-emerald-300 hover:bg-app-bg cursor-pointer"
          >
            Drop a PDF resume here or browse
          </label>
        )}

        <label className="block text-xs font-medium text-app-muted mb-1">Full name (optional)</label>
        <input
          type="text"
          placeholder="Your name"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          className="w-full border border-app-border rounded-lg px-3 py-2 mb-4 text-sm"
        />

        <div className="flex gap-2 justify-end">
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button onClick={handleCreate} disabled={!title.trim() || submitting}>
            {submitting ? 'Creating…' : 'Create'}
          </Button>
        </div>
      </div>
    </div>
  )
}
