import { z } from "zod";
import { env } from "../../config/env.js";
import { generateContentGoverned } from "../ai/aiGateway.js";
import { parseAiJson } from "../ai/aiJsonService.js";
import { withAiRetry } from "../ai/aiRetryService.js";

const classificationSchema = z.object({
  isInternshipRelated: z.boolean(),
  kind: z.enum([
    "acceptance",
    "interview",
    "oa",
    "rejection",
    "recruiter_reply",
    "other",
  ]),
  company: z.string().nullable(),
  role: z.string().nullable(),
  confidence: z.number().min(0).max(1),
  reason: z.string().nullable(),
});

export type EmailClassification = z.infer<typeof classificationSchema>;

export async function classifyInternshipEmail(params: {
  sender: string | null;
  subject: string;
  snippet: string | null;
  bodyText: string;
}): Promise<EmailClassification> {
  const systemPrompt = [
    "You classify emails for an internship application tracker.",
    "Only mark isInternshipRelated true when the email is about a specific internship/job application, recruiter reply, interview, online assessment, acceptance/offer, or rejection.",
    "Do not treat newsletters, generic job alerts, marketing emails, promotions, or platform recommendations as internship-related unless they contain a direct application outcome or recruiter conversation.",
    "Use 'oa' for online assessments, coding tests, HackerRank/Codility/SHL/assessment invitations, or take-home tests.",
    "Use 'acceptance' for offers, congratulations, next-step acceptance, or being selected.",
    "Use 'interview' for interview invitations/scheduling.",
    "Use 'recruiter_reply' for meaningful recruiter/application replies that are not one of the other outcomes.",
    "Respond with a single JSON object only.",
  ].join(" ");

  const bodyText = params.bodyText.slice(0, 6000);
  const userPrompt = `Sender: ${params.sender ?? ""}
Subject: ${params.subject}
Snippet: ${params.snippet ?? ""}

Email body:
"""
${bodyText}
"""

Return JSON exactly like:
{
  "isInternshipRelated": boolean,
  "kind": "acceptance"|"interview"|"oa"|"rejection"|"recruiter_reply"|"other",
  "company": string|null,
  "role": string|null,
  "confidence": number,
  "reason": string|null
}`;

  const parsed = await withAiRetry(async () => {
    const response = await generateContentGoverned({
      model: env.GEMINI_MODEL,
      contents: userPrompt,
      config: {
        systemInstruction: systemPrompt,
        temperature: 0,
        responseMimeType: "application/json",
      },
    });

    const content = response.text;
    if (!content) throw new Error("Empty AI response");
    return parseAiJson(content);
  });

  return classificationSchema.parse(parsed);
}
