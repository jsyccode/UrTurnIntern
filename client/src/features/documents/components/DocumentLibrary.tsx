import { useState } from 'react'
import type { Document } from '../types'
import { DocumentCard } from './DocumentCard'
import { DocumentDetailsModal } from './DocumentDetailsModal'
import { UploadDropzone, type UploadInput } from './UploadDropzone'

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
  const [selected, setSelected] = useState<Document | null>(null)

  function handleUpload(input: UploadInput) {
    onUploadDocument?.(input)
  }

  function handleDelete(id: string) {
    onDeleteDocument?.(id)
    setSelected(current => current?.id === id ? null : current)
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
            <span className="text-sm font-semibold">Resumes</span>
          </div>
        </div>
        <span className="text-xs text-gray-500">{documents.length} files</span>
      </div>

      <div className="max-w-5xl mx-auto p-4 flex flex-col gap-4">
        <UploadDropzone onUpload={handleUpload} />

        {documents.length === 0 ? (
          <div className="border border-dashed border-gray-200 rounded-2xl p-10 text-center text-sm text-gray-400">
            No resumes here yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {documents.map(doc => (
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
