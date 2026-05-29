import { useMemo, useState } from 'react'
import type { Document, DocumentKind } from '../types'
import { SAMPLE_DOCUMENTS } from '../sampleDocuments'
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
  onBack?: () => void
}

export function DocumentLibrary({ onBack }: Props) {
  const [documents, setDocuments] = useState<Document[]>(SAMPLE_DOCUMENTS)
  const [filter, setFilter] = useState<Filter>('all')
  const [selected, setSelected] = useState<Document | null>(null)

  const visible = useMemo(
    () => (filter === 'all' ? documents : documents.filter(d => d.kind === filter)),
    [documents, filter]
  )

  function handleUpload(input: UploadInput) {
    setDocuments(prev => [
      {
        id: crypto.randomUUID(),
        name: input.name,
        kind: input.kind,
        fileName: input.fileName,
        sizeBytes: input.sizeBytes,
        uploadedAt: new Date().toISOString(),
      },
      ...prev,
    ])
  }

  function handleDelete(id: string) {
    setDocuments(prev => prev.filter(d => d.id !== id))
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-100 px-5 h-12 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={() => onBack?.()}
            className="text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors text-gray-600"
          >
            ← Back
          </button>
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-emerald-500" />
            <span className="text-sm font-semibold">Documents</span>
          </div>
        </div>
        <span className="text-xs text-gray-500">{documents.length} files</span>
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
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-800 font-medium'
                  : 'border-gray-200 text-gray-500 hover:bg-gray-50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {visible.length === 0 ? (
          <div className="border border-dashed border-gray-200 rounded-2xl p-10 text-center text-sm text-gray-400">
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
