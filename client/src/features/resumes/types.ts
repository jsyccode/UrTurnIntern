/**
 * Shared Resume Types
 *
 * These types are used across client and server for type safety.
 * Keep this file in sync with server/src/modules/resumes/resumeTypes.ts
 *
 * The resume follows a structured JSON schema that supports:
 * - Contact information
 * - Professional summary
 * - Education history
 * - Personal projects
 * - Professional experience
 * - Skills and interests
 *
 * Each entry can include evidence metadata for matching without RAG:
 * - tags: categorical labels for matching
 * - technologies: tech stack used
 * - metrics: quantified achievements
 * - impact: business or user outcome
 * - evidenceNotes: context for AI matching
 */

// ============================================================================
// BULLET METADATA
// ============================================================================

/**
 * Evidence metadata for a single resume bullet.
 * Used for deterministic job-resume matching without vector search.
 */
export type ResumeBullet = {
  /** Unique identifier for this bullet */
  id: string
  /** The bullet text displayed in the resume */
  text: string
  /** Categorical tags for matching (e.g., "automation", "data extraction") */
  tags: string[]
  /** Technologies used (e.g., "Python", "FastAPI") */
  technologies: string[]
  /** Quantified achievements (e.g., "12+ hours/week to under 1 minute") */
  metrics: string[]
  /** Business or user impact (e.g., "Reduced manual processing") */
  impact?: string
  /** Additional context for AI matching and tailoring */
  evidenceNotes?: string
}

// ============================================================================
// CONTACT INFORMATION
// ============================================================================

/**
 * Contact information section of the resume.
 * All fields except fullName are optional to support partial resumes.
 */
export type ResumeContact = {
  /** Full name of the candidate (required) */
  fullName: string
  /** Phone number (optional) */
  phone?: string
  /** Email address (optional) */
  email?: string
  /** LinkedIn profile URL (optional) */
  linkedin?: string
  /** GitHub profile URL (optional) */
  github?: string
  /** Portfolio website URL (optional) */
  portfolio?: string
}

// ============================================================================
// SUMMARY SECTION
// ============================================================================

/**
 * Professional summary or objective section.
 * Brief narrative about the candidate.
 */
export type ResumeSummary = {
  /** Freeform text summary (max ~200 words) */
  text: string
}

// ============================================================================
// EDUCATION SECTION
// ============================================================================

/**
 * Single education entry (e.g., university, bootcamp, certification).
 * Can include multiple achievements via bullets.
 */
export type EducationEntry = {
  /** Unique identifier for this education entry */
  id: string
  /** Institution name (e.g., "National University of Singapore") */
  institution: string
  /** Qualification (e.g., "Bachelor of Computing") */
  qualification: string
  /** Start date in ISO format (YYYY-MM-DD) or free text */
  startDate?: string
  /** End date in ISO format (YYYY-MM-DD) or free text */
  endDate?: string
  /** GPA, honours, or other grade info */
  grade?: string
  /** Achievement bullets (e.g., awards, honors, coursework highlights) */
  bullets: ResumeBullet[]
}

// ============================================================================
// PERSONAL PROJECTS SECTION
// ============================================================================

/**
 * Single personal/side project entry.
 * Can be toggled on/off for different resume versions.
 */
export type ProjectEntry = {
  /** Unique identifier for this project */
  id: string
  /** Project name */
  name: string
  /** Technologies used in this project */
  technologies: string[]
  /** Project start date (YYYY-MM-DD) or free text */
  startDate?: string
  /** Project end date (YYYY-MM-DD) or free text */
  endDate?: string
  /** Project achievements and features */
  bullets: ResumeBullet[]
  /** Whether this project should be included in exported resumes */
  isIncluded: boolean
}

// ============================================================================
// PROFESSIONAL EXPERIENCE SECTION
// ============================================================================

/**
 * Single job/internship experience entry.
 * Can be toggled on/off for different resume versions.
 */
export type ExperienceEntry = {
  /** Unique identifier for this experience */
  id: string
  /** Company or organization name */
  organisation: string
  /** Job title or role */
  role: string
  /** Location (e.g., "Singapore", "Remote") */
  location?: string
  /** Employment start date (YYYY-MM-DD) or free text */
  startDate?: string
  /** Employment end date (YYYY-MM-DD) or free text */
  endDate?: string
  /** Job achievements and responsibilities */
  bullets: ResumeBullet[]
  /** Whether this experience should be included in exported resumes */
  isIncluded: boolean
}

// ============================================================================
// SKILLS & INTERESTS SECTION
// ============================================================================

/**
 * Combined skills and interests section.
 * Flatter structure compared to project/experience entries.
 */
export type SkillsInterests = {
  /** Technical skills (e.g., "Python", "System Design", "Database Optimization") */
  technicalSkills: string[]
  /** Tools and software (e.g., "Git", "Docker", "Figma") */
  tools: string[]
  /** Personal interests (e.g., "Open Source", "Mentoring", "Teaching") */
  interests: string[]
}

// ============================================================================
// COMPLETE RESUME JSON
// ============================================================================

/**
 * The complete structured resume data.
 * This is the primary data model for all resume operations.
 * Stored as resume_json in database.
 */
export type ResumeJson = {
  /** Contact information section */
  contact: ResumeContact
  /** Professional summary section */
  summary: ResumeSummary
  /** Education history (array for multiple degrees/certifications) */
  education: EducationEntry[]
  /** Personal/side projects (togglable per version) */
  personalProjects: ProjectEntry[]
  /** Professional work experience (togglable per version) */
  professionalExperience: ExperienceEntry[]
  /** Skills and professional interests */
  skillsInterests: SkillsInterests
}

// ============================================================================
// API RESPONSE TYPES
// ============================================================================

/**
 * Resume Data Transfer Object for API responses.
 * Used when sending resume data to/from the frontend.
 */
export type ResumeDto = {
  /** Unique resume ID */
  id: string
  /** User-facing resume title (e.g., "Master Resume 2026") */
  title: string
  /** The structured resume data */
  resumeJson: ResumeJson
  /** Reference to source uploaded document if parsed from file (optional) */
  sourceDocumentId: string | null
  /** ISO timestamp of creation */
  createdAt: string
  /** ISO timestamp of last update */
  updatedAt: string
}

/**
 * Resume version for tailored/specialized versions.
 * Extends base resume with application and matching information.
 */
export type ResumeVersionDto = {
  /** Unique version ID */
  id: string
  /** Reference to the base/master resume; null if the base resume was deleted */
  baseResumeId: string | null
  /** Reference to the application this version was created for (optional) */
  applicationId: string | null
  /** User-facing version name (e.g., "Grab SWE Intern - Jun 2026") */
  title: string
  /** The tailored resume data */
  resumeJson: ResumeJson
  /** Target company name (optional, for convenience) */
  targetCompany: string | null
  /** Target role (optional, for convenience) */
  targetRole: string | null
  /** Job-resume match score (0-100, optional) */
  matchScore: number | null
  /** ISO timestamp of creation */
  createdAt: string
  /** ISO timestamp of last update */
  updatedAt: string
}

// ============================================================================
// REQUEST TYPES (added for the AI Resume Builder feature)
// ============================================================================

/** Request body for creating a resume (mirrors server CreateResumeRequest). */
export type CreateResumeRequest = {
  title: string
  resumeJson: ResumeJson
  sourceDocumentId?: string | null
}

/** Request body for updating a resume. */
export type UpdateResumeRequest = Partial<CreateResumeRequest>

// ============================================================================
// FACTORY FUNCTIONS
// ============================================================================

/**
 * Create an empty resume JSON structure.
 * Useful for initializing new resumes or as a template.
 *
 * @param contactName - Full name of the candidate
 * @returns Empty resume with provided contact name
 */
export function createEmptyResume(contactName: string): ResumeJson {
  return {
    contact: {
      fullName: contactName,
      phone: undefined,
      email: undefined,
      linkedin: undefined,
      github: undefined,
      portfolio: undefined,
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
 * Useful when adding new bullets in the editor.
 *
 * @param bulletText - The bullet text
 * @param bulletId - Unique ID for this bullet
 * @returns Resume bullet with empty metadata
 */
export function createEmptyResumeBullet(
  bulletText: string,
  bulletId: string = crypto.randomUUID?.() || `bullet-${Date.now()}`
): ResumeBullet {
  return {
    id: bulletId,
    text: bulletText,
    tags: [],
    technologies: [],
    metrics: [],
    impact: undefined,
    evidenceNotes: undefined,
  }
}

/**
 * Create an empty education entry.
 * @param entryId - Unique ID for this entry
 */
export function createEmptyEducationEntry(
  entryId: string = crypto.randomUUID?.() || `edu-${Date.now()}`
): EducationEntry {
  return {
    id: entryId,
    institution: '',
    qualification: '',
    startDate: undefined,
    endDate: undefined,
    grade: undefined,
    bullets: [],
  }
}

/**
 * Create an empty project entry.
 * @param entryId - Unique ID for this entry
 */
export function createEmptyProjectEntry(
  entryId: string = crypto.randomUUID?.() || `proj-${Date.now()}`
): ProjectEntry {
  return {
    id: entryId,
    name: '',
    technologies: [],
    startDate: undefined,
    endDate: undefined,
    bullets: [],
    isIncluded: true,
  }
}

/**
 * Create an empty experience entry.
 * @param entryId - Unique ID for this entry
 */
export function createEmptyExperienceEntry(
  entryId: string = crypto.randomUUID?.() || `exp-${Date.now()}`
): ExperienceEntry {
  return {
    id: entryId,
    organisation: '',
    role: '',
    location: undefined,
    startDate: undefined,
    endDate: undefined,
    bullets: [],
    isIncluded: true,
  }
}
