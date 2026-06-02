import type { Document } from '../types'

const RESUME_STYLE = { bg: '#E1F5EE', color: '#085041', label: 'Resume' }

function formatDate(dateStr: string) {
  const date = new Date(dateStr)
  return date.toLocaleDateString('en-SG', { day: 'numeric', month: 'short', year: 'numeric' })
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

interface Props {
  document: Document
  onView?: () => void
  onDelete?: () => void
}

export function DocumentCard({ document, onView, onDelete }: Props) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 p-4 flex flex-col gap-3 hover:border-gray-300 transition-colors">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-9 h-9 rounded-lg flex items-center justify-center text-base flex-shrink-0"
            style={{ background: RESUME_STYLE.bg, color: RESUME_STYLE.color }}
            aria-hidden
          >
            📄
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-gray-900 truncate">{document.name}</p>
            <p className="text-xs text-gray-400 truncate">{document.fileName}</p>
          </div>
        </div>
        <span
          className="text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0"
          style={{ background: RESUME_STYLE.bg, color: RESUME_STYLE.color }}
        >
          {RESUME_STYLE.label}
        </span>
      </div>

      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-400">
          {formatSize(document.sizeBytes)} · {formatDate(document.uploadedAt)}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            onClick={onView}
            className="text-xs px-2.5 py-1 border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors text-gray-600"
          >
            View
          </button>
          <button
            onClick={onDelete}
            className="text-xs px-2.5 py-1 border border-gray-200 rounded-lg hover:bg-red-50 hover:border-red-200 hover:text-red-600 transition-colors text-gray-600"
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  )
}
