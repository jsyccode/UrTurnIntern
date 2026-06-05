// Document model: a file uploaded against an application, stored in the private
// 'application-documents' Storage bucket. Plain TS only (matches the applications/
// jobContexts module split). The browser never gets the storage path directly;
// instead the DTO carries a short-lived signed `url`.

// snake_case row as stored in Postgres.
export type DocumentRow = {
  id: string;
  user_id: string;
  application_id: string;
  file_name: string;
  storage_path: string;
  mime_type: string | null;
  size_bytes: number | null;
  created_at: string;
  updated_at: string;
};

// camelCase DTO for API responses (omits user_id + storage_path, like the other
// modules; adds a transient signed `url` the client uses to view/download).
export type DocumentDto = {
  id: string;
  applicationId: string;
  fileName: string;
  mimeType: string | null;
  sizeBytes: number | null;
  url: string | null;
  createdAt: string;
  updatedAt: string;
};

export function documentRowToDto(row: DocumentRow, url: string | null): DocumentDto {
  return {
    id: row.id,
    applicationId: row.application_id,
    fileName: row.file_name,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    url,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
