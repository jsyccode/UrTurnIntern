export type DocumentKind =
  | 'resume'
  | 'cover_letter'
  | 'transcript'
  | 'certificate'
  | 'other'

export interface Document {
  id: string
  name: string
  kind: DocumentKind
  fileName: string
  sizeBytes: number
  uploadedAt: string
}

export type ApplicationDocument = UploadedApplicationDocument | LinkedApplicationDocument

export interface UploadedApplicationDocument {
  id: string
  name: string
  source: 'upload'
  type: string
  url: string
}

export interface LinkedApplicationDocument {
  id: string
  name: string
  source: 'library'
  fileName: string
  libraryDocumentId: string
}
