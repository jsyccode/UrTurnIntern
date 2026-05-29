import { Button } from '@/components/ui/button'
import type { Document, DocumentKind } from '../types'

const KIND_LABELS: Record<DocumentKind, string> = {
  resume: 'Resume',
  cover_letter: 'Cover Letter',
  transcript: 'Transcript',
  certificate: 'Certificate',
  other: 'Other',
}

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString('en-SG', { day: 'numeric', month: 'short', year: 'numeric' })
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

interface Props {
  document: Document
  onClose: () => void
}

export function DocumentDetailsModal({ document, onClose }: Props) {
  return (
    <div
      className="fixed inset-0 bg-black/30 flex items-center justify-center z-10 p-4"
      onClick={onClose}
    >
      <div
        className="bg-white border border-gray-100 rounded-2xl p-5 max-w-md w-full"
        onClick={e => e.stopPropagation()}
      >
        <h2 className="text-base font-semibold mb-1">{document.name}</h2>
        <p className="text-xs text-gray-400 mb-4">{document.fileName}</p>

        <dl className="text-sm divide-y divide-gray-100">
          <div className="flex justify-between py-2">
            <dt className="text-gray-500">Type</dt>
            <dd className="text-gray-900">{KIND_LABELS[document.kind]}</dd>
          </div>
          <div className="flex justify-between py-2">
            <dt className="text-gray-500">Size</dt>
            <dd className="text-gray-900">{formatSize(document.sizeBytes)}</dd>
          </div>
          <div className="flex justify-between py-2">
            <dt className="text-gray-500">Uploaded</dt>
            <dd className="text-gray-900">{formatDate(document.uploadedAt)}</dd>
          </div>
        </dl>

        <div className="mt-4 rounded-lg bg-gray-50 border border-gray-100 p-4 text-center text-xs text-gray-400">
          File preview will appear here once Supabase Storage is connected.
        </div>

        <div className="flex justify-end mt-4">
          <Button variant="outline" onClick={onClose}>Close</Button>
        </div>
      </div>
    </div>
  )
}
