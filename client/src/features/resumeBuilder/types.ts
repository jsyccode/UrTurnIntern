export type SectionMatch = {
  sectionType: 'professional_experience' | 'personal_project'
  sectionItemId: string
  title: string
  matchScore: number
  matchedSignals: string[]
  recommendation: string
}

export type MatchAnalysis = {
  overallMatchScore: number
  sectionMatches: SectionMatch[]
  strongMatches: string[]
  missingSignals: string[]
  recommendedActions: string[]
}
