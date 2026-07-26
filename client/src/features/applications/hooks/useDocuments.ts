import { useCallback, useEffect, useState } from 'react'
import { api, apiUpload } from '@/lib/api'
import type { DocumentDto, DocumentKind } from '@/features/applications/documentTypes'

export async function uploadDocuments(
  applicationId: string,
  files: File[],
  accessToken: string,
  kind?: DocumentKind
): Promise<DocumentDto[]> {
  const data = await apiUpload<{ documents: DocumentDto[] }>(
    `/api/documents/${applicationId}`,
    { files, accessToken, fields: kind ? { kind } : undefined }
  )
  return data.documents
}

export async function updateDocumentKind(
  applicationId: string,
  documentId: string,
  kind: DocumentKind,
  accessToken: string
): Promise<DocumentDto> {
  const data = await api<{ document: DocumentDto }>(
    `/api/documents/${applicationId}/${documentId}`,
    { method: 'PATCH', accessToken, body: { kind } }
  )
  return data.document
}

export async function listDocuments(
  applicationId: string,
  accessToken: string
): Promise<DocumentDto[]> {
  const data = await api<{ documents: DocumentDto[] }>(
    `/api/documents/${applicationId}`,
    { accessToken }
  )
  return data.documents
}

export function useDocuments(applicationId: string, accessToken: string | null, onDocumentsChanged?: () => void) {
  const [documents, setDocuments] = useState<DocumentDto[]>([])
  const [loading, setLoading] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!accessToken) return
    let active = true
    const load = async () => {
      setLoading(true)
      setError(null)
      try {
        const docs = await listDocuments(applicationId, accessToken)
        if (active) setDocuments(docs)
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load documents')
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [applicationId, accessToken])

  const upload = useCallback(
    async (files: File[], kind?: DocumentKind) => {
      if (!accessToken) throw new Error('Not authenticated')
      if (files.length === 0) return
      setUploading(true)
      setError(null)
      try {
        const created = await uploadDocuments(applicationId, files, accessToken, kind)
        if (kind === 'resume') {
          // Uploading a resume demotes any previously-tagged resume document
          // server-side; re-fetch rather than append so that demotion shows
          // up locally too, instead of leaving a stale duplicate.
          setDocuments(await listDocuments(applicationId, accessToken))
        } else {
          setDocuments((prev) => [...prev, ...created])
        }
        onDocumentsChanged?.()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to upload documents')
        throw err
      } finally {
        setUploading(false)
      }
    },
    [applicationId, accessToken, onDocumentsChanged]
  )

  const setKind = useCallback(
    async (documentId: string, kind: DocumentKind) => {
      if (!accessToken) throw new Error('Not authenticated')
      setError(null)
      try {
        await updateDocumentKind(applicationId, documentId, kind, accessToken)
        // Re-fetch: setting kind="resume" demotes any other resume document
        // server-side, so a single-item local patch would miss that.
        setDocuments(await listDocuments(applicationId, accessToken))
        onDocumentsChanged?.()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update document')
        throw err
      }
    },
    [applicationId, accessToken, onDocumentsChanged]
  )

  const remove = useCallback(
    async (documentId: string) => {
      if (!accessToken) throw new Error('Not authenticated')
      setError(null)
      try {
        await api<void>(`/api/documents/${applicationId}/${documentId}`, {
          method: 'DELETE',
          accessToken,
        })
        setDocuments((prev) => prev.filter((d) => d.id !== documentId))
        onDocumentsChanged?.()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to delete document')
        throw err
      }
    },
    [applicationId, accessToken, onDocumentsChanged]
  )

  return { documents, loading, uploading, error, upload, setKind, remove }
}
