export type InterviewQuestionType =
  | 'behavioral'
  | 'technical'
  | 'role_specific'
  | 'company'
  | 'logistics'

export type InterviewQuestion = {
  id: string
  type: InterviewQuestionType
  question: string
  whyAsked: string
  suggestedStructure: string[]
  skillSignals: string[]
}

export type InterviewPracticeSession = {
  application: {
    id: string
    company: string
    role: string
  }
  focusAreas: string[]
  questions: InterviewQuestion[]
}

export type InterviewPracticeAnswer = {
  questionId: string
  question: string
  answer: string
}

export type QuestionFeedback = {
  questionId: string
  score: number
  feedback: string
  strongerAnswer: string
}

export type InterviewPracticeFeedback = {
  overallScore: number
  summary: string
  strengths: string[]
  improvements: string[]
  nextPracticePlan: string[]
  questionFeedback: QuestionFeedback[]
}
