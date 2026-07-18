import type { Document, DocumentKind } from '../types'

const KIND_STYLES: Record<DocumentKind, { bg: string; color: string; label: string }> = {
  resume:       { bg: '#E1F5EE', color: '#085041', label: 'Resume' },
  cover_letter: { bg: '#E6F1FB', color: '#0C447C', label: 'Cover Letter' },
  transcript:   { bg: '#EEEDFE', color: '#3C3489', label: 'Transcript' },
  certificate:  { bg: '#FAEEDA', color: '#633806', label: 'Certificate' },
  other:        { bg: '#F1F1F1', color: '#475569', label: 'Other' },
}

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
  const k = KIND_STYLES[document.kind]

  return (
    <div className="bg-card rounded-xl border border-border p-4 flex flex-col gap-3 hover:border-input transition-colors">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-9 h-9 rounded-lg flex items-center justify-center text-base flex-shrink-0"
            style={{ background: k.bg, color: k.color }}
            aria-hidden
          >
            📄
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground truncate">{document.name}</p>
            <p className="text-xs text-muted-foreground/70 truncate">{document.fileName}</p>
          </div>
        </div>
        <span
          className="text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0"
          style={{ background: k.bg, color: k.color }}
        >
          {k.label}
        </span>
      </div>

      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground/70">
          {formatSize(document.sizeBytes)} · {formatDate(document.uploadedAt)}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            onClick={onView}
            className="text-xs px-2.5 py-1 border border-border rounded-lg hover:bg-muted transition-colors text-muted-foreground"
          >
            View
          </button>
          <button
            onClick={onDelete}
            className="text-xs px-2.5 py-1 border border-border rounded-lg hover:bg-destructive/10 hover:border-destructive/30 hover:text-destructive transition-colors text-muted-foreground"
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  )
}
