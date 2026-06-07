// Client mirror of server/src/modules/documents/documentTypes.ts (DocumentDto).
// Intentional duplication: there is no shared client/server package in this repo
// (job context + resume types are duplicated the same way). Keep both in sync.

export type DocumentDto = {
  id: string
  applicationId: string
  fileName: string
  mimeType: string | null
  sizeBytes: number | null
  url: string | null
  createdAt: string
  updatedAt: string
}
