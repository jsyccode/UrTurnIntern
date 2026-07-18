import { useMemo, useState } from 'react'
import type { Document, DocumentKind } from '../types'
import { DocumentCard } from './DocumentCard'
import { DocumentDetailsModal } from './DocumentDetailsModal'
import { UploadDropzone, type UploadInput } from './UploadDropzone'

type Filter = 'all' | DocumentKind

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'resume', label: 'Resumes' },
  { value: 'cover_letter', label: 'Cover Letters' },
  { value: 'transcript', label: 'Transcripts' },
  { value: 'certificate', label: 'Certificates' },
  { value: 'other', label: 'Other' },
]

interface Props {
  documents: Document[]
  onBack?: () => void
  onDeleteDocument?: (id: string) => void
  onUploadDocument?: (input: UploadInput) => void
}

export function DocumentLibrary({
  documents,
  onBack,
  onDeleteDocument,
  onUploadDocument,
}: Props) {
  const [filter, setFilter] = useState<Filter>('all')
  const [selected, setSelected] = useState<Document | null>(null)

  const visible = useMemo(
    () => (filter === 'all' ? documents : documents.filter(d => d.kind === filter)),
    [documents, filter]
  )

  function handleUpload(input: UploadInput) {
    onUploadDocument?.(input)
  }

  function handleDelete(id: string) {
    onDeleteDocument?.(id)
    setSelected(current => current?.id === id ? null : current)
  }

  return (
    <div className="min-h-screen bg-muted">
      <div className="bg-card border-b border-border px-5 h-12 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={() => onBack?.()}
            className="text-xs px-3 py-1.5 border border-border rounded-lg hover:bg-muted transition-colors text-muted-foreground"
          >
            ← Back
          </button>
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-primary" />
            <span className="text-sm font-semibold">Documents</span>
          </div>
        </div>
        <span className="text-xs text-muted-foreground">{documents.length} files</span>
      </div>

      <div className="max-w-5xl mx-auto p-4 flex flex-col gap-4">
        <UploadDropzone onUpload={handleUpload} />

        <div className="flex flex-wrap gap-2">
          {FILTERS.map(f => (
            <button
              key={f.value}
              onClick={() => setFilter(f.value)}
              className={`px-3 py-1 rounded-full text-xs border transition-colors ${
                filter === f.value
                  ? 'bg-primary/10 border-primary/50 text-primary font-medium'
                  : 'border-border text-muted-foreground hover:bg-muted'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {visible.length === 0 ? (
          <div className="border border-dashed border-border rounded-2xl p-10 text-center text-sm text-muted-foreground/70">
            No documents here yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {visible.map(doc => (
              <DocumentCard
                key={doc.id}
                document={doc}
                onView={() => setSelected(doc)}
                onDelete={() => handleDelete(doc.id)}
              />
            ))}
          </div>
        )}
      </div>

      {selected && (
        <DocumentDetailsModal document={selected} onClose={() => setSelected(null)} />
      )}
    </div>
  )
}
