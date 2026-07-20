import type { z } from "zod";
import type {
  interviewPracticeFeedbackSchema,
  interviewPracticeSessionSchema,
} from "./interviewPracticeSchema.js";

export type InterviewPracticeSession = z.infer<typeof interviewPracticeSessionSchema>;
export type InterviewPracticeFeedback = z.infer<typeof interviewPracticeFeedbackSchema>;
