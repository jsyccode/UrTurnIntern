import { z } from "zod";

export const interviewQuestionSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["behavioral", "technical", "role_specific", "company", "logistics"]),
  question: z.string().min(1),
  whyAsked: z.string().min(1),
  suggestedStructure: z.array(z.string().min(1)).min(1),
  skillSignals: z.array(z.string().min(1)).default([]),
});

export const interviewPracticeSessionSchema = z.object({
  application: z.object({
    id: z.string().min(1),
    company: z.string().min(1),
    role: z.string().min(1),
  }),
  focusAreas: z.array(z.string().min(1)).min(1),
  questions: z.array(interviewQuestionSchema).min(5).max(8),
});

export const answerSchema = z.object({
  questionId: z.string().min(1),
  question: z.string().min(1),
  answer: z.string().min(1),
});

export const evaluateInterviewPracticeSchema = z.object({
  answers: z.array(answerSchema).min(1),
});

export const questionFeedbackSchema = z.object({
  questionId: z.string().min(1),
  score: z.number().min(1).max(5),
  feedback: z.string().min(1),
  strongerAnswer: z.string().min(1),
});

export const interviewPracticeFeedbackSchema = z.object({
  overallScore: z.number().min(1).max(5),
  summary: z.string().min(1),
  strengths: z.array(z.string().min(1)).min(1),
  improvements: z.array(z.string().min(1)).min(1),
  nextPracticePlan: z.array(z.string().min(1)).min(1),
  questionFeedback: z.array(questionFeedbackSchema).min(1),
});
