// Job Context model: AI-extracted, structured representation of a job posting.
// Plain TS only (Zod lives in jobContextSchema.ts), matching the applications module split.

/**
 * C3: Atomic, de-duplicated requirement emitted by the richer JD extractor.
 * Optional on JobContext — old records without it fall back to signal-list scoring.
 */
export type AtomicRequirement = {
  label: string;
  tier: "must" | "preferred";
  importance: "high" | "medium" | "low";
  category: "technical" | "domain" | "soft_skill" | "responsibility" | "qualification" | "other";
  evidenceQuote: string;  // verbatim substring from the JD (fabrications detected & dropped)
  fieldOfStudy?: string;  // qualification reqs only (e.g. "Computer Science")
  alternativeGroup?: string; // shared id for "X or Y or Z" interchangeable alternatives
  confidence: number;     // 0–1
};

export type JobSignal = {
  label: string
  category: 'technical' | 'domain' | 'soft_skill' | 'responsibility' | 'qualification' | 'other'
  importance: 'high' | 'medium' | 'low'
  evidence: string
}

export type ResumeSignal = {
  signal: string
  reason: string
  priority: 'high' | 'medium' | 'low'
  evidence: string
}

export type TailoringStrategy = {
  summaryFocus: string[]
  projectFocus: string[]
  experienceFocus: string[]
  skillsToEmphasise: string[]
  skillsToAvoidOveremphasising: string[]
}

export type AnalyticsClassification = {
  roleCategory: string
  industry: string
  confidence: number
  reason: string
}

export type JobContext = {
  // C3: atomic requirements list (optional — absent on older records).
  requirements?: AtomicRequirement[]
  roleSummary: string
  roleCategory:
    | 'frontend' | 'backend' | 'fullstack' | 'data'
    | 'ai_ml' | 'product' | 'operations' | 'other' | 'unknown'
  seniority: 'internship' | 'graduate' | 'junior' | 'unknown'
  responsibilities: JobSignal[]
  requiredSkills: JobSignal[]
  preferredSkills: JobSignal[]
  technicalKeywords: JobSignal[]
  softSkillKeywords: JobSignal[]
  resumeSignalsWanted: ResumeSignal[]
  tailoringStrategy: TailoringStrategy
  analyticsClassification: AnalyticsClassification
  confidence: number
  warnings: string[]
}

export type JobContextStatus = 'pending' | 'ready' | 'failed'

// snake_case row as stored in Postgres.
export type JobContextRow = {
  id: string
  user_id: string
  application_id: string
  source_url: string | null
  source_text: string
  context_json: JobContext
  status: JobContextStatus
  confidence: number | null
  error_message: string | null
  created_at: string
  updated_at: string
}

// camelCase DTO for API responses (omits user_id, like ApplicationDto/ResumeDto).
export type JobContextDto = {
  id: string
  applicationId: string
  sourceUrl: string | null
  sourceText: string
  contextJson: JobContext
  status: JobContextStatus
  confidence: number | null
  errorMessage: string | null
  createdAt: string
  updatedAt: string
}

export function jobContextRowToDto(row: JobContextRow): JobContextDto {
  return {
    id: row.id,
    applicationId: row.application_id,
    sourceUrl: row.source_url,
    sourceText: row.source_text,
    contextJson: row.context_json,
    status: row.status,
    confidence: row.confidence,
    errorMessage: row.error_message,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function createEmptyJobContext(): JobContext {
  return {
    roleSummary: '',
    roleCategory: 'unknown',
    seniority: 'unknown',
    responsibilities: [],
    requiredSkills: [],
    preferredSkills: [],
    technicalKeywords: [],
    softSkillKeywords: [],
    resumeSignalsWanted: [],
    tailoringStrategy: {
      summaryFocus: [],
      projectFocus: [],
      experienceFocus: [],
      skillsToEmphasise: [],
      skillsToAvoidOveremphasising: [],
    },
    analyticsClassification: {
      roleCategory: 'Other',
      industry: 'Unknown industry',
      confidence: 0,
      reason: 'No analytics classification available.',
    },
    confidence: 0,
    warnings: [],
  }
}
