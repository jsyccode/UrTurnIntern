import { useMemo, useState } from 'react'
import type { Document, DocumentKind } from '../types'
import { DocumentCard } from './DocumentCard'
import { DocumentDetailsModal } from './DocumentDetailsModal'
import { UploadDropzone, type UploadInput } from './UploadDropzone'
import { ThemeSwitcher } from '@/components/theme/ThemeSwitcher'
import { AppLogo } from '@/components/AppLogo'
import { Button } from '@/components/ui/button'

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
    <div className="min-h-screen app-page">
      <div className="bg-app-panel border-b border-app-border px-5 h-12 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            onClick={() => onBack?.()}
            className="h-auto w-auto text-xs px-3 py-1.5 border border-app-border rounded-lg hover:bg-app-bg transition-colors text-app-muted"
          >
            ← Back
          </Button>
          <div className="flex items-center gap-2">
            <AppLogo size={28} />
            <span className="text-sm font-semibold">Documents</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-app-muted">{documents.length} files</span>
          <ThemeSwitcher />
        </div>
      </div>

      <div className="max-w-5xl mx-auto p-4 flex flex-col gap-4">
        <UploadDropzone onUpload={handleUpload} />

        <div className="flex flex-wrap gap-2">
          {FILTERS.map(f => (
            <Button
              key={f.value}
              variant="ghost"
              onClick={() => setFilter(f.value)}
              className={`h-auto w-auto px-3 py-1 rounded-full text-xs border transition-colors ${
                filter === f.value
                  ? 'bg-emerald-400/10 border-emerald-400 text-app-success font-medium'
                  : 'border-app-border text-app-muted hover:bg-app-bg'
              }`}
            >
              {f.label}
            </Button>
          ))}
        </div>

        {visible.length === 0 ? (
          <div className="border border-dashed border-app-border rounded-2xl p-10 text-center text-sm text-app-faint">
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
