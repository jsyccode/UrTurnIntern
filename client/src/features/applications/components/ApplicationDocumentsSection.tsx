import { useDocuments } from '@/features/applications/hooks/useDocuments'
import { DocumentUploadSection, type DocumentDisplayItem } from './DocumentUploadSection'
import { ResumeSection } from './ResumeSection'
import type { ApplicationResumeSummary } from '@/features/applications/types'

interface Props {
  applicationId: string
  accessToken: string
  resume: ApplicationResumeSummary | null | undefined
  onSetResume: (resumeId: string | null) => Promise<unknown>
  onDocumentsChanged?: () => void
}

// Detail-panel documents section: persists uploads to the backend via
// useDocuments. Mirrors how ApplicationJobContextTab wraps useJobContext, so the
// hook is only mounted while the panel is open. Renders the resume picker and
// the general "other documents" uploader off a single shared useDocuments
// instance, so they always agree on which document (if any) is the resume.
export function ApplicationDocumentsSection({
  applicationId,
  accessToken,
  resume,
  onSetResume,
  onDocumentsChanged,
}: Props) {
  const { documents, loading, uploading, error, upload, setKind, remove } = useDocuments(
    applicationId,
    accessToken,
    onDocumentsChanged
  )

  const otherDocuments: DocumentDisplayItem[] = documents
    .filter((doc) => doc.kind !== 'resume')
    .map((doc) => ({
      id: doc.id,
      name: doc.fileName,
      type: doc.mimeType,
      url: doc.url,
      kind: doc.kind,
    }))

  return (
    <div className="space-y-3">
      <ResumeSection
        accessToken={accessToken}
        resume={resume}
        uploading={uploading}
        onUploadResume={(file) => void upload([file], 'resume')}
        onChooseLibraryResume={(resumeId) => void onSetResume(resumeId)}
        onRemoveResume={() => {
          if (resume?.source === 'library') void onSetResume(null)
          else if (resume?.source === 'upload') void remove(resume.id)
        }}
      />
      <DocumentUploadSection
        documents={otherDocuments}
        busy={uploading}
        onAddDocuments={(files, kind) => void upload(Array.from(files), kind)}
        onRemove={(id) => void remove(id)}
        onMarkAsResume={(id) => void setKind(id, 'resume')}
      />
      {loading && <p className="text-xs text-app-faint mt-1">Loading documents…</p>}
      {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
    </div>
  )
}
