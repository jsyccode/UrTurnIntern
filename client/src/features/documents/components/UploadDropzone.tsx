import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { DocumentKind } from '../types'

const KINDS: { value: DocumentKind; label: string }[] = [
  { value: 'resume', label: 'Resume' },
  { value: 'cover_letter', label: 'Cover Letter' },
  { value: 'transcript', label: 'Transcript' },
  { value: 'certificate', label: 'Certificate' },
  { value: 'other', label: 'Other' },
]

export interface UploadInput {
  name: string
  kind: DocumentKind
  fileName: string
  sizeBytes: number
}

interface Props {
  onUpload?: (input: UploadInput) => void
}

export function UploadDropzone({ onUpload }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [name, setName] = useState('')
  const [kind, setKind] = useState<DocumentKind>('resume')
  const [dragging, setDragging] = useState(false)

  function selectFile(next: File | null) {
    setFile(next)
    if (next && !name.trim()) {
      setName(next.name.replace(/\.[^.]+$/, ''))
    }
  }

  function handleSubmit() {
    if (!file) return
    onUpload?.({
      name: name.trim() || file.name,
      kind,
      fileName: file.name,
      sizeBytes: file.size,
    })
    setFile(null)
    setName('')
    setKind('resume')
    if (inputRef.current) inputRef.current.value = ''
  }

  return (
    <div className="bg-card border border-border rounded-2xl p-5">
      <h2 className="text-base font-semibold mb-1">Upload a document</h2>
      <p className="text-xs text-muted-foreground mb-4">Resumes, cover letters, transcripts and certificates (PDF).</p>

      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={e => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => {
          e.preventDefault()
          setDragging(false)
          selectFile(e.dataTransfer.files?.[0] ?? null)
        }}
        className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
          dragging ? 'border-primary/50 bg-primary/10' : 'border-border hover:bg-muted'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.doc,.docx"
          className="hidden"
          onChange={e => selectFile(e.target.files?.[0] ?? null)}
        />
        {file ? (
          <p className="text-sm text-foreground">
            <span className="font-medium">{file.name}</span>
            <span className="text-muted-foreground/70"> · {(file.size / 1024).toFixed(0)} KB</span>
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            Drag &amp; drop a file here, or <span className="text-primary font-medium">browse</span>
          </p>
        )}
      </div>

      {file && (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Display name</label>
            <input
              className="w-full border border-border rounded-lg px-3 py-2 text-sm outline-none focus:border-input"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. SWE Resume"
            />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Type</label>
            <select
              className="w-full border border-border rounded-lg px-3 py-2 text-sm outline-none focus:border-input"
              value={kind}
              onChange={e => setKind(e.target.value as DocumentKind)}
            >
              {KINDS.map(k => <option key={k.value} value={k.value}>{k.label}</option>)}
            </select>
          </div>
        </div>
      )}

      <div className="flex justify-end mt-4">
        <Button onClick={handleSubmit} disabled={!file}>Add document</Button>
      </div>
    </div>
  )
}
