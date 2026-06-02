import type { Document } from './types'

// Static seed data for the UI-only document library. Replaced by Supabase
// Storage + the `documents` table in Sprint 3.
export const SAMPLE_DOCUMENTS: Document[] = [
  {
    id: '1',
    name: 'Software Engineering Resume',
    fileName: 'tan-swe-resume-2026.pdf',
    sizeBytes: 184_320,
    uploadedAt: '2026-05-20T09:14:00Z',
  },
]
