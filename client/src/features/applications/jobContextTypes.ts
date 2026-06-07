// Client mirror of server/src/modules/jobContexts/jobContextTypes.ts.
// Intentional duplication: there is no shared client/server package in this repo
// (the resume types are duplicated the same way). Keep both files in sync.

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
