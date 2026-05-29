import type { Document } from './types'

// Static seed data for the UI-only document library. Replaced by Supabase
// Storage + the `documents` table in Sprint 3.
export const SAMPLE_DOCUMENTS: Document[] = [
  {
    id: '1',
    name: 'Software Engineering Resume',
    kind: 'resume',
    fileName: 'tan-swe-resume-2026.pdf',
    sizeBytes: 184_320,
    uploadedAt: '2026-05-20T09:14:00Z',
  },
  {
    id: '2',
    name: 'Grab Cover Letter',
    kind: 'cover_letter',
    fileName: 'grab-cover-letter.pdf',
    sizeBytes: 52_140,
    uploadedAt: '2026-05-18T15:02:00Z',
  },
  {
    id: '3',
    name: 'Academic Transcript',
    kind: 'transcript',
    fileName: 'smu-transcript-y1s2.pdf',
    sizeBytes: 301_870,
    uploadedAt: '2026-05-10T11:30:00Z',
  },
  {
    id: '4',
    name: 'AWS Cloud Practitioner',
    kind: 'certificate',
    fileName: 'aws-ccp-cert.pdf',
    sizeBytes: 96_510,
    uploadedAt: '2026-04-28T08:45:00Z',
  },
]
