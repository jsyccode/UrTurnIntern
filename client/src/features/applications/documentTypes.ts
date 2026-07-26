// Client mirror of server/src/modules/documents/documentTypes.ts (DocumentDto).
// Intentional duplication: there is no shared client/server package in this repo
// (job context + resume types are duplicated the same way). Keep both in sync.

export type DocumentKind = 'resume' | 'cover_letter' | 'transcript' | 'other'

export const DOCUMENT_KIND_LABELS: Record<DocumentKind, string> = {
  resume: 'Resume',
  cover_letter: 'Cover letter',
  transcript: 'Transcript',
  other: 'Other',
}

export type DocumentDto = {
  id: string
  applicationId: string
  fileName: string
  mimeType: string | null
  sizeBytes: number | null
  kind: DocumentKind
  url: string | null
  createdAt: string
  updatedAt: string
}
