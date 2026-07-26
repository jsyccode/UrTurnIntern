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

// A failed request, carrying the machine-readable `code` the server attaches (e.g. `ai_daily_quota`,
// `ai_overloaded`, `ai_timeout`) so callers can branch on the SPECIFIC reason — not just the message
// text — and pick the right UI (message + call-to-action). `status` is 0 for a network-level failure
// where no HTTP response ever arrived.
export class ApiError extends Error {
  readonly status: number
  readonly code: string | undefined
  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

// Pull the server's `{ error, code }` failure body into an ApiError. Falls back to a status line when
// the body is missing/opaque.
function toApiError(data: unknown, status: number): ApiError {
  const obj = data && typeof data === 'object' ? (data as Record<string, unknown>) : {}
  const message = 'error' in obj ? String(obj.error) : `Request failed with status ${status}`
  const code = 'code' in obj ? String(obj.code) : undefined
  return new ApiError(message, status, code)
}

export async function api<T>(path: string, options: ApiOptions): Promise<T> {
  const { method = 'GET', body, accessToken } = options

  // Build fetch request with Authorization header. The server expects a
  // bearer token in `Authorization` which is validated in server middleware.
  // fetch only rejects on a network-level failure (offline, DNS, server down, CORS) — surface that
  // as a clear ApiError instead of a raw "TypeError: Failed to fetch" leaking to the UI.
  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError("Couldn't reach the server. Check your connection and try again.", 0, 'network_error')
  }

  // 204 No Content -> return undefined.
  if (response.status === 204) {
    return undefined as T
  }

  // Attempt to parse JSON; if it fails, assume an empty object.
  const data = await response.json().catch(() => ({}))

  // If the server responded with !ok, surface its `{ error, code }` so callers can branch on the
  // specific reason (see ApiError).
  if (!response.ok) {
    throw toApiError(data, response.status)
  }

  return data as T
}

// Multipart upload helper for file endpoints. Unlike `api`, this sends a
// `FormData` body and intentionally omits `Content-Type` so the browser sets
// the multipart boundary itself. Files are appended under the `files` field,
// matching the server's `upload.array("files")`.
export async function apiUpload<T>(
  path: string,
  options: { files: File[]; accessToken: string; fields?: Record<string, string> }
): Promise<T> {
  const { files, accessToken, fields } = options
  const form = new FormData()
  for (const file of files) {
    form.append('files', file)
  }
  for (const [key, value] of Object.entries(fields ?? {})) {
    form.append(key, value)
  }

  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: form,
    })
  } catch {
    throw new ApiError("Couldn't reach the server. Check your connection and try again.", 0, 'network_error')
  }

  if (response.status === 204) {
    return undefined as T
  }

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    throw toApiError(data, response.status)
  }

  return data as T
}
