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
