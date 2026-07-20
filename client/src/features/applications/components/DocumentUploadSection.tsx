import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'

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
      <p className="text-xs font-medium text-app-muted mb-1">Documents</p>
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
        {busy ? 'Uploading…' : 'Drop files here or browse'}
      </label>
      {documents.length > 0 && (
        <div className="mt-2 space-y-1">
          {documents.map((document) => (
            <div key={document.id} className="flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setPreviewDocument(document)}
                className="h-auto w-auto justify-start flex-1 text-left text-sm text-app-accent hover:underline truncate"
              >
                {document.name}
              </Button>
              {onRemove && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    if (previewDocument?.id === document.id) setPreviewDocument(null)
                    onRemove(document.id)
                  }}
                  className="h-auto w-auto text-xs text-app-faint hover:text-red-600 flex-shrink-0"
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
