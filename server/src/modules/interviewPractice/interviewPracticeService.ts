import { fetchOwnedRow } from "../../lib/ownership.js";
import {
  evaluateInterviewPracticeWithAi,
  generateInterviewPracticeWithAi,
} from "./interviewPracticeAiService.js";
import type { InterviewPracticeFeedback, InterviewPracticeSession } from "./interviewPracticeTypes.js";

type ApplicationPracticeContext = {
  id: string;
  company: string;
  role: string;
  job_description: string | null;
  job_contexts?:
    | { status: string; context_json: unknown; source_text: string | null }
    | { status: string; context_json: unknown; source_text: string | null }[]
    | null;
};

async function getApplicationPracticeContext(userId: string, applicationId: string) {
  const row = await fetchOwnedRow<ApplicationPracticeContext>(
    "applications",
    "id, company, role, job_description, job_contexts(status, context_json, source_text)",
    applicationId,
    userId,
    "Application not found"
  );
  const contexts = Array.isArray(row.job_contexts)
    ? row.job_contexts
    : row.job_contexts
      ? [row.job_contexts]
      : [];
  const readyContext = contexts.find((context) => context.status === "ready");

  return {
    id: row.id,
    company: row.company,
    role: row.role,
    jobDescription: readyContext?.source_text ?? row.job_description ?? null,
    jobContext: readyContext?.context_json ?? null,
  };
}

export async function createInterviewPracticeSession(
  userId: string,
  applicationId: string
): Promise<InterviewPracticeSession> {
  const context = await getApplicationPracticeContext(userId, applicationId);
  return generateInterviewPracticeWithAi(context);
}

export async function evaluateInterviewPracticeSession(
  userId: string,
  applicationId: string,
  answers: Array<{ questionId: string; question: string; answer: string }>
): Promise<InterviewPracticeFeedback> {
  const context = await getApplicationPracticeContext(userId, applicationId);
  return evaluateInterviewPracticeWithAi({ context, answers });
}
