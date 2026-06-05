// Small wrapper used by client hooks to call the backend API.
// Responsibilities:
// - Prefix requests with the configured `VITE_API_URL`.
// - Add `Authorization: Bearer <accessToken>` header (provided by the
//   client session). This is how the server identifies the user.
// - Handle JSON serialization and basic error extraction.

const API_URL = import.meta.env.VITE_API_URL as string

if (!API_URL) {
  throw new Error('Missing VITE_API_URL environment variable')
}

export type ApiOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  body?: unknown
  accessToken: string
}

export async function api<T>(path: string, options: ApiOptions): Promise<T> {
  const { method = 'GET', body, accessToken } = options

  // Build fetch request with Authorization header. The server expects a
  // bearer token in `Authorization` which is validated in server middleware.
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  // 204 No Content -> return undefined.
  if (response.status === 204) {
    return undefined as T
  }

  // Attempt to parse JSON; if it fails, assume an empty object.
  const data = await response.json().catch(() => ({}))

  // If server responded with !ok, try to surface a helpful message. The
  // server commonly returns `{ error: 'message' }` for failures.
  if (!response.ok) {
    const message =
      (data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : null) ?? `Request failed with status ${response.status}`
    throw new Error(message)
  }

  return data as T
}

// Multipart upload helper for file endpoints. Unlike `api`, this sends a
// `FormData` body and intentionally omits `Content-Type` so the browser sets
// the multipart boundary itself. Files are appended under the `files` field,
// matching the server's `upload.array("files")`.
export async function apiUpload<T>(
  path: string,
  options: { files: File[]; accessToken: string }
): Promise<T> {
  const { files, accessToken } = options
  const form = new FormData()
  for (const file of files) {
    form.append('files', file)
  }

  const response = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    body: form,
  })

  if (response.status === 204) {
    return undefined as T
  }

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    const message =
      (data && typeof data === 'object' && 'error' in data
        ? String((data as { error: unknown }).error)
        : null) ?? `Request failed with status ${response.status}`
    throw new Error(message)
  }

  return data as T
}
