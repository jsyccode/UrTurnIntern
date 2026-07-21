import { env } from "../../config/env.js";
import { generateContentGoverned } from "../ai/aiGateway.js";
import { parseAiJson, parseAiResponse } from "../ai/aiJsonService.js";
import { withAiRetry, AiServiceError } from "../ai/aiRetryService.js";
import { thinkingLevel } from "../ai/thinkingLevel.js";
import {
  interviewPracticeFeedbackSchema,
  interviewPracticeSessionSchema,
} from "./interviewPracticeSchema.js";
import type { InterviewPracticeFeedback, InterviewPracticeSession } from "./interviewPracticeTypes.js";

type PracticeApplicationContext = {
  id: string;
  company: string;
  role: string;
  jobDescription: string | null;
  jobContext: unknown;
};

export async function generateInterviewPracticeWithAi(
  context: PracticeApplicationContext
): Promise<InterviewPracticeSession> {
  const systemPrompt = [
    "You are an internship interview coach.",
    "Create realistic practice questions tailored to the exact company, role, and job context.",
    "Blend behavioral, role-specific, technical, company-motivation, and logistics questions when relevant.",
    "Do not invent private company facts. If company details are missing, tailor to the role and job description.",
    "Return one JSON object only.",
  ].join(" ");

  const userPrompt = `Application:
Company: ${context.company}
Role: ${context.role}

Job description or notes:
"""
${context.jobDescription ?? "No job description available."}
"""

Structured job context, if available:
${JSON.stringify(context.jobContext ?? null)}

Return JSON with exactly this shape:
{
  "application": { "id": "${context.id}", "company": "${context.company}", "role": "${context.role}" },
  "focusAreas": ["short focus area"],
  "questions": [
    {
      "id": "q1",
      "type": "behavioral"|"technical"|"role_specific"|"company"|"logistics",
      "question": "question text",
      "whyAsked": "why this matters for this role",
      "suggestedStructure": ["answer ingredient or structure step"],
      "skillSignals": ["skill or trait assessed"]
    }
  ]
}

Create 6 questions. Make them specific enough that a generic answer would feel weak.`;

  // GEMINI_MODEL (gemini-3.1-flash-lite) runs first for latency/cost; GEMINI_PARSE_MODEL
  // is the fallback on transient failures (but not on quota exhaustion). Use the same
  // thinking-level tuning as the job description parser so both features share
  // quality/latency characteristics.
  const callModel = (model: string, temperature: number) =>
    withAiRetry(async () => {
      const response = await generateContentGoverned({
        model,
        contents: userPrompt,
        config: {
          systemInstruction: systemPrompt,
          temperature,
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: thinkingLevel(env.GEMINI_PARSE_THINKING_LEVEL) },
        },
      });

      const content = response.text;
      if (!content) throw new Error("Empty AI response");
      return parseAiJson(content);
    });

  let parsed: unknown;
  try {
    parsed = await callModel(env.GEMINI_MODEL, 0.35);
  } catch (err) {
    const isQuota = err instanceof AiServiceError && (err.code === "ai_daily_quota" || err.code === "ai_minute_quota");
    if (isQuota || env.GEMINI_PARSE_MODEL === env.GEMINI_MODEL) throw err;
    console.error(
      `[interviewPracticeAi] primary model ${env.GEMINI_MODEL} failed after retries (${(err as Error).message}); falling back to ${env.GEMINI_PARSE_MODEL}`
    );
    parsed = await callModel(env.GEMINI_PARSE_MODEL, 0.35);
  }

  return parseAiResponse(interviewPracticeSessionSchema, parsed, "interview practice");
}

export async function evaluateInterviewPracticeWithAi(params: {
  context: PracticeApplicationContext;
  answers: Array<{ questionId: string; question: string; answer: string }>;
}): Promise<InterviewPracticeFeedback> {
  const systemPrompt = [
    "You are a precise, encouraging interview coach.",
    "Evaluate the candidate's practice answers against the role, company, and job context.",
    "Give candid, actionable feedback and concrete improvements.",
    "Return one JSON object only.",
  ].join(" ");

  const userPrompt = `Application:
Company: ${params.context.company}
Role: ${params.context.role}

Job description or notes:
"""
${params.context.jobDescription ?? "No job description available."}
"""

Structured job context, if available:
${JSON.stringify(params.context.jobContext ?? null)}

Candidate answers:
${JSON.stringify(params.answers, null, 2)}

Return JSON with exactly this shape:
{
  "overallScore": number from 1 to 5,
  "summary": "brief overall assessment",
  "strengths": ["specific strength"],
  "improvements": ["specific improvement"],
  "nextPracticePlan": ["next practice action"],
  "questionFeedback": [
    {
      "questionId": "matching id",
      "score": number from 1 to 5,
      "feedback": "specific feedback",
      "strongerAnswer": "what a stronger answer should add or sound like"
    }
  ]
}`;

  // Same primary/fallback pattern for evaluation; use parse thinking level for consistency.
  const callEvalModel = (model: string, temperature: number) =>
    withAiRetry(async () => {
      const response = await generateContentGoverned({
        model,
        contents: userPrompt,
        config: {
          systemInstruction: systemPrompt,
          temperature,
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: thinkingLevel(env.GEMINI_PARSE_THINKING_LEVEL) },
        },
      });

      const content = response.text;
      if (!content) throw new Error("Empty AI response");
      return parseAiJson(content);
    });

  let parsed: unknown;
  try {
    parsed = await callEvalModel(env.GEMINI_MODEL, 0.25);
  } catch (err) {
    const isQuota = err instanceof AiServiceError && (err.code === "ai_daily_quota" || err.code === "ai_minute_quota");
    if (isQuota || env.GEMINI_PARSE_MODEL === env.GEMINI_MODEL) throw err;
    console.error(
      `[interviewPracticeAi] primary model ${env.GEMINI_MODEL} failed after retries (${(err as Error).message}); falling back to ${env.GEMINI_PARSE_MODEL}`
    );
    parsed = await callEvalModel(env.GEMINI_PARSE_MODEL, 0.25);
  }

  return parseAiResponse(interviewPracticeFeedbackSchema, parsed, "interview feedback");
}
