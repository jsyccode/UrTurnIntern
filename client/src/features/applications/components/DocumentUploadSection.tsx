import { useId, useState } from 'react'

// A single item to display in the list. Works for both persisted documents
// (signed `url`, server `mimeType`) and not-yet-uploaded files selected on the
// Add page (object-URL `url`, the File's `type`).
export type DocumentDisplayItem = {
  id: string
  name: string
  type: string | null
  url: string | null
}

interface Props {
  documents: DocumentDisplayItem[]
  onAddDocuments: (files: FileList) => void
  onRemove?: (id: string) => void
  busy?: boolean
}

// Presentational drag-and-drop document zone. Stateless except for the local
// image preview. Parents decide where the files go (upload immediately in the
// detail panel, or hold locally on the Add page).
export function DocumentUploadSection({ documents, onAddDocuments, onRemove, busy }: Props) {
  const inputId = useId()
  const [previewDocument, setPreviewDocument] = useState<DocumentDisplayItem | null>(null)

  function handleFiles(files: FileList | null) {
    if (files && files.length > 0) {
      onAddDocuments(files)
    }
  }

  return (
    <div className="pt-2">
      <p className="text-xs font-medium text-muted-foreground mb-1">Documents</p>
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
        className="block rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground hover:border-primary/40 hover:bg-accent cursor-pointer"
      >
        {busy ? 'Uploading…' : 'Drop files here or browse'}
      </label>
      {documents.length > 0 && (
        <div className="mt-2 space-y-1">
          {documents.map((document) => (
            <div key={document.id} className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setPreviewDocument(document)}
                className="flex-1 text-left text-sm text-primary hover:underline truncate"
              >
                {document.name}
              </button>
              {onRemove && (
                <button
                  type="button"
                  onClick={() => {
                    if (previewDocument?.id === document.id) setPreviewDocument(null)
                    onRemove(document.id)
                  }}
                  className="text-xs text-muted-foreground/70 hover:text-destructive flex-shrink-0"
                  aria-label={`Remove ${document.name}`}
                >
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {previewDocument && (
        <div className="mt-3 rounded-lg border border-border bg-muted p-2">
          <div className="flex items-center justify-between gap-3 mb-2">
            <p className="text-xs font-medium text-muted-foreground truncate">{previewDocument.name}</p>
            {previewDocument.url && (
              <a
                href={previewDocument.url}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-primary hover:underline flex-shrink-0"
              >
                Open file
              </a>
            )}
          </div>
          {previewDocument.type?.startsWith('image/') && previewDocument.url ? (
            <img
              src={previewDocument.url}
              alt={previewDocument.name}
              className="max-h-64 w-full rounded-md object-contain bg-card"
            />
          ) : (
            <p className="text-xs text-muted-foreground">
              Preview is only available for images. Use Open file to view this document.
            </p>
          )}
        </div>
      )}
    </div>
  )
}
