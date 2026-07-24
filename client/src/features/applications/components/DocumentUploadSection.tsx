import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { DOCUMENT_KIND_LABELS, type DocumentKind } from '@/features/applications/documentTypes'

export type DocumentDisplayItem = {
  id: string
  name: string
  type: string | null
  url: string | null
  kind: DocumentKind
}

const UPLOAD_KINDS: DocumentKind[] = ['cover_letter', 'transcript', 'other']

interface Props {
  documents: DocumentDisplayItem[]
  onAddDocuments: (files: FileList, kind: DocumentKind) => void
  onRemove?: (id: string) => void
  onMarkAsResume?: (id: string) => void
  busy?: boolean
}

export function DocumentUploadSection({
  documents,
  onAddDocuments,
  onRemove,
  onMarkAsResume,
  busy,
}: Props) {
  const inputId = useId()
  const [previewDocument, setPreviewDocument] = useState<DocumentDisplayItem | null>(null)
  const [uploadKind, setUploadKind] = useState<DocumentKind>('other')

  function handleFiles(files: FileList | null) {
    if (files && files.length > 0) {
      onAddDocuments(files, uploadKind)
    }
  }

  return (
    <div className="pt-2">
      <p className="text-xs font-medium text-app-muted mb-1">Other documents</p>
      <div className="mb-1.5 flex gap-1">
        {UPLOAD_KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            onClick={() => setUploadKind(kind)}
            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors ${
              uploadKind === kind
                ? 'border-app-accent bg-app-accent/10 text-app-accent'
                : 'border-app-border text-app-muted hover:bg-app-bg'
            }`}
          >
            {DOCUMENT_KIND_LABELS[kind]}
          </button>
        ))}
      </div>
      <input
        id={inputId}
        type="file"
        multiple
        className="hidden"
        onChange={(event) => {
          handleFiles(event.target.files)
          event.target.value = ''
        }}
      />
      <label
        htmlFor={inputId}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault()
          handleFiles(event.dataTransfer.files)
        }}
        className="block rounded-lg border border-dashed border-app-border px-3 py-4 text-center text-xs text-app-muted hover:border-app-accent hover:bg-app-bg cursor-pointer"
      >
        {busy ? 'Uploading…' : `Drop files here or browse (as ${DOCUMENT_KIND_LABELS[uploadKind]})`}
      </label>
      {documents.length > 0 && (
        <div className="mt-2 space-y-1">
          {documents.map((document) => (
            <div key={document.id} className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setPreviewDocument(document)}
                className="h-auto w-auto min-w-0 flex-1 justify-start truncate text-left text-sm text-app-accent hover:underline"
              >
                {document.name}
              </Button>
              <span className="shrink-0 rounded-full bg-app-soft px-1.5 py-0.5 text-[10px] font-medium text-app-muted">
                {DOCUMENT_KIND_LABELS[document.kind]}
              </span>
              {onMarkAsResume && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => onMarkAsResume(document.id)}
                  className="h-auto w-auto shrink-0 text-xs text-app-faint hover:text-app-accent"
                >
                  Mark as resume
                </Button>
              )}
              {onRemove && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    if (previewDocument?.id === document.id) setPreviewDocument(null)
                    onRemove(document.id)
                  }}
                  className="h-auto w-auto shrink-0 text-xs text-app-faint hover:text-red-600"
                  aria-label={`Remove ${document.name}`}
                >
                  Remove
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
      {previewDocument && (
        <div className="mt-3 rounded-lg border border-app-border bg-app-bg p-2">
          <div className="flex items-center justify-between gap-3 mb-2">
            <p className="text-xs font-medium text-app-muted truncate">{previewDocument.name}</p>
            {previewDocument.url && (
              <a
                href={previewDocument.url}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-app-accent hover:underline flex-shrink-0"
              >
                Open file
              </a>
            )}
          </div>
          {previewDocument.type?.startsWith('image/') && previewDocument.url ? (
            <img
              src={previewDocument.url}
              alt={previewDocument.name}
              className="max-h-64 w-full rounded-md object-contain bg-app-panel"
            />
          ) : (
            <p className="text-xs text-app-muted">
              Preview is only available for images. Use Open file to view this document.
            </p>
          )}
        </div>
      )}
    </div>
  )
}
