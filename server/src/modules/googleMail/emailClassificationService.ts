import { z } from "zod";
import { env } from "../../config/env.js";
import { generateContentGoverned } from "../ai/aiGateway.js";
import { parseAiJson, parseAiResponse } from "../ai/aiJsonService.js";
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
  // One-sentence plain-English summary for the notification card. Sanitized in
  // `sanitizeTldr` before this schema runs, so a missing/malformed value from
  // the model becomes null here rather than failing the whole classification.
  tldr: z.string().max(200).nullable(),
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
    "Also write a one-sentence, plain-English tldr (max ~15 words) summarizing what the email tells the applicant, e.g. \"Shopee invites you to a HackerRank assessment due 24 July.\" Use null if you cannot summarize confidently.",
    "confidence must be a decimal number between 0 and 1 (e.g. 0.9), never a percentage (never 90) and never outside that range.",
    "The email body may include an older forwarded or quoted message below the current one (e.g. after a line like \"On [date], [person] wrote:\" or \"-----Original Message-----\"). Base your classification on the newest message only, and treat any quoted/forwarded content only as background context.",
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
  "confidence": number (0 to 1, not a percentage),
  "reason": string|null,
  "tldr": string|null
}`;

  // Schema validation runs INSIDE withAiRetry (via parseAiResponse, which throws
  // AiFormatError rather than a raw ZodError) so a wrong-shaped response — e.g. a
  // confidence of 90 instead of 0.9 — is retried like any other transient AI
  // failure instead of crashing the whole classification on the first miss.
  return withAiRetry(async () => {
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
    const parsed = parseAiJson(content);
    return parseAiResponse(classificationSchema, sanitizeTldr(parsed), "email classification");
  });
}

// The model occasionally omits `tldr` or returns something other than a short
// string. Coerce it to a safe `string | null` BEFORE schema validation so a
// flaky tldr never fails the whole classification (which the caller depends
// on for isInternshipRelated/kind/confidence).
function sanitizeTldr(parsed: unknown): unknown {
  if (typeof parsed !== "object" || parsed === null) return parsed;
  const record = parsed as Record<string, unknown>;
  const raw = record.tldr;
  const tldr = typeof raw === "string" && raw.trim().length > 0 ? raw.trim().slice(0, 200) : null;
  return { ...record, tldr };
}
