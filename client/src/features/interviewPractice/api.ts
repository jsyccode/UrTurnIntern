import { api } from '@/lib/api'
import type {
  InterviewPracticeAnswer,
  InterviewPracticeFeedback,
  InterviewPracticeSession,
} from './types'

export async function createInterviewPracticeSession(
  applicationId: string,
  accessToken: string
): Promise<InterviewPracticeSession> {
  const data = await api<{ session: InterviewPracticeSession }>(
    `/api/interview-practice/${applicationId}`,
    {
      method: 'POST',
      accessToken,
    }
  )
  return data.session
}

export async function evaluateInterviewPracticeSession(
  applicationId: string,
  answers: InterviewPracticeAnswer[],
  accessToken: string
): Promise<InterviewPracticeFeedback> {
  const data = await api<{ feedback: InterviewPracticeFeedback }>(
    `/api/interview-practice/${applicationId}/evaluate`,
    {
      method: 'POST',
      body: { answers },
      accessToken,
    }
  )
  return data.feedback
}
