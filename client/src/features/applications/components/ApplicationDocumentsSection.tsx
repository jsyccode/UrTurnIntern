import { useDocuments } from '@/features/applications/hooks/useDocuments'
import { DocumentUploadSection, type DocumentDisplayItem } from './DocumentUploadSection'

interface Props {
  applicationId: string
  accessToken: string
  onDocumentsChanged?: () => void
}

// Detail-panel documents section: persists uploads to the backend via
// useDocuments. Mirrors how ApplicationJobContextTab wraps useJobContext, so the
// hook is only mounted while the panel is open.
export function ApplicationDocumentsSection({ applicationId, accessToken, onDocumentsChanged }: Props) {
  const { documents, loading, uploading, error, upload, remove } = useDocuments(
    applicationId,
    accessToken,
    onDocumentsChanged
  )

  const items: DocumentDisplayItem[] = documents.map((doc) => ({
    id: doc.id,
    name: doc.fileName,
    type: doc.mimeType,
    url: doc.url,
  }))

  return (
    <div>
      <DocumentUploadSection
        documents={items}
        busy={uploading}
        onAddDocuments={(files) => void upload(Array.from(files))}
        onRemove={(id) => void remove(id)}
      />
      {loading && <p className="text-xs text-muted-foreground/70 mt-1">Loading documents…</p>}
      {error && <p className="text-xs text-destructive mt-1">{error}</p>}
    </div>
  )
}
