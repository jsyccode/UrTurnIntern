/**
 * Server-side Resume Types
 *
 * Mirror of client/src/features/resumes/types.ts for server code.
 * Must be kept in sync with client types for type safety.
 * This file is used by backend services, controllers, and database operations.
 */

// ============================================================================
// RE-EXPORT CLIENT TYPES
// ============================================================================
// In a real monorepo, you might import these from a shared package.
// For now, duplicate the types or use a shared import path.

/** Evidence metadata for a single resume bullet */
export type ResumeBullet = {
  id: string
  text: string
  tags: string[]
  technologies: string[]
  metrics: string[]
  impact?: string
  evidenceNotes?: string
}

/** Contact information section */
export type ResumeContact = {
  fullName: string
  phone?: string
  email?: string
  linkedin?: string
  github?: string
  portfolio?: string
}

/** Professional summary section */
export type ResumeSummary = {
  text: string
}

/** Single education entry */
export type EducationEntry = {
  id: string
  institution: string
  qualification: string
  startDate?: string
  endDate?: string
  grade?: string
  bullets: ResumeBullet[]
}

/** Single personal/side project */
export type ProjectEntry = {
  id: string
  name: string
  technologies: string[]
  startDate?: string
  endDate?: string
  bullets: ResumeBullet[]
  isIncluded: boolean
}

/** Single professional experience */
export type ExperienceEntry = {
  id: string
  organisation: string
  role: string
  location?: string
  startDate?: string
  endDate?: string
  bullets: ResumeBullet[]
  isIncluded: boolean
}

/** Skills and interests section */
export type SkillsInterests = {
  technicalSkills: string[]
  tools: string[]
  interests: string[]
}

/** Complete structured resume data */
export type ResumeJson = {
  contact: ResumeContact
  summary: ResumeSummary
  education: EducationEntry[]
  personalProjects: ProjectEntry[]
  professionalExperience: ExperienceEntry[]
  skillsInterests: SkillsInterests
}

// ============================================================================
// DATABASE ROW TYPES
// ============================================================================

/**
 * Resume row from database (snake_case from Supabase).
 * Use this for database queries; convert to camelCase DTOs for API responses.
 */
export type ResumeRow = {
  id: string
  user_id: string
  title: string
  resume_json: ResumeJson
  source_document_id: string | null
  created_at: string
  updated_at: string
}

/**
 * Resume version row from database.
 */
export type ResumeVersionRow = {
  id: string
  user_id: string
  // Nullable: cleared to null (not cascade-deleted) when the base resume is removed.
  base_resume_id: string | null
  application_id: string | null
  title: string
  resume_json: ResumeJson
  target_company: string | null
  target_role: string | null
  match_score: number | null
  created_at: string
  updated_at: string
}

// ============================================================================
// API DTO TYPES
// ============================================================================

/**
 * Resume Data Transfer Object for API responses (camelCase).
 * Convert ResumeRow to this before sending to frontend.
 */
export type ResumeDto = {
  id: string
  title: string
  resumeJson: ResumeJson
  sourceDocumentId: string | null
  createdAt: string
  updatedAt: string
}

/**
 * Resume version DTO for API responses.
 */
export type ResumeVersionDto = {
  id: string
  baseResumeId: string | null
  applicationId: string | null
  title: string
  resumeJson: ResumeJson
  targetCompany: string | null
  targetRole: string | null
  matchScore: number | null
  createdAt: string
  updatedAt: string
}

// ============================================================================
// REQUEST TYPES
// ============================================================================

/**
 * Request body for creating or updating a resume.
 */
export type CreateResumeRequest = {
  title: string
  resumeJson: ResumeJson
  sourceDocumentId?: string | null
}

/**
 * Request body for updating a resume.
 */
export type UpdateResumeRequest = Partial<CreateResumeRequest>

/**
 * Request body for creating a resume version.
 */
export type CreateResumeVersionRequest = {
  applicationId: string | null
  title: string
  resumeJson: ResumeJson
  targetCompany?: string | null
  targetRole?: string | null
  matchScore?: number | null
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Convert database row (snake_case) to API DTO (camelCase).
 */
export function rowToDto(row: ResumeRow): ResumeDto {
  return {
    id: row.id,
    title: row.title,
    resumeJson: row.resume_json,
    sourceDocumentId: row.source_document_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

/**
 * Convert database version row (snake_case) to API DTO (camelCase).
 */
export function versionRowToDto(row: ResumeVersionRow): ResumeVersionDto {
  return {
    id: row.id,
    baseResumeId: row.base_resume_id,
    applicationId: row.application_id,
    title: row.title,
    resumeJson: row.resume_json,
    targetCompany: row.target_company,
    targetRole: row.target_role,
    matchScore: row.match_score,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

/**
 * Create an empty resume JSON structure.
 */
export function createEmptyResume(contactName: string): ResumeJson {
  return {
    contact: {
      fullName: contactName,
    },
    summary: {
      text: '',
    },
    education: [],
    personalProjects: [],
    professionalExperience: [],
    skillsInterests: {
      technicalSkills: [],
      tools: [],
      interests: [],
    },
  }
}

/**
 * Create an empty resume bullet with default metadata.
 */
export function createEmptyResumeBullet(
  bulletText: string,
  bulletId: string = `bullet-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
): ResumeBullet {
  return {
    id: bulletId,
    text: bulletText,
    tags: [],
    technologies: [],
    metrics: [],
  }
}
