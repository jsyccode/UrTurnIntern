import { useCallback, useEffect, useState } from 'react'
import { api, apiUpload } from '@/lib/api'
import type { DocumentDto } from '@/features/applications/documentTypes'

// Plain functions (no hook) so callers without a mounted hook — e.g. the
// "Add application" flow, which uploads right after creating the app — can
// reuse the exact same network logic.
export async function uploadDocuments(
  applicationId: string,
  files: File[],
  accessToken: string
): Promise<DocumentDto[]> {
  const data = await apiUpload<{ documents: DocumentDto[] }>(
    `/api/documents/${applicationId}`,
    { files, accessToken }
  )
  return data.documents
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

// Hook: loads, uploads and deletes documents for a single application. Mirrors
// useJobContext (load on mount, expose async actions that update local state).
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
    async (files: File[]) => {
      if (!accessToken) throw new Error('Not authenticated')
      if (files.length === 0) return
      setUploading(true)
      setError(null)
      try {
        const created = await uploadDocuments(applicationId, files, accessToken)
        setDocuments((prev) => [...prev, ...created])
        onDocumentsChanged?.()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to upload documents')
        throw err
      } finally {
        setUploading(false)
      }
    },
    [applicationId, accessToken]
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
    [applicationId, accessToken]
  )

  return { documents, loading, uploading, error, upload, remove }
}
