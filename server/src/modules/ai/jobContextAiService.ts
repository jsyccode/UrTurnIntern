import { GoogleGenAI } from "@google/genai";
import { env } from "../../config/env.js";
import type { JobContext } from "../jobContexts/jobContextTypes.js";
import { jobContextSchema } from "../jobContexts/jobContextSchema.js";
import { parseAiJson } from "./aiJsonService.js";
import { withAiRetry } from "./aiRetryService.js";

// Lazily construct the client so the server boots even without a key configured.
function getClient(): GoogleGenAI {
  if (!env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is not configured on the server");
  }
  return new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
}

export async function extractJobContextWithAi(params: {
  company: string;
  role: string;
  sourceText: string;
}): Promise<JobContext> {
  const { company, role, sourceText } = params;
  const ai = getClient();

  const systemPrompt = [
    "You are a job-listing extraction engine for an internship resume builder.",
    "Extract ONLY information supported by the provided job text.",
    "Separate required skills from preferred skills.",
    "Every signal must include short evidence quoted/paraphrased from the job text.",
    "If something is unclear, leave it empty and add a warning.",
    "Respond with a single JSON object only — no prose, no markdown.",
  ].join(" ");

  const userPrompt = `Job title: ${role}
Company: ${company}

Job description:
"""
${sourceText}
"""

Return JSON with exactly these keys:
{
  "roleSummary": string,
  "roleCategory": "frontend"|"backend"|"fullstack"|"data"|"ai_ml"|"product"|"operations"|"other"|"unknown",
  "seniority": "internship"|"graduate"|"junior"|"unknown",
  "responsibilities": [{ "label": string, "category": "technical"|"domain"|"soft_skill"|"responsibility"|"qualification"|"other", "importance": "high"|"medium"|"low", "evidence": string }],
  "requiredSkills": [ /* same shape as responsibilities */ ],
  "preferredSkills": [ /* same shape */ ],
  "technicalKeywords": [ /* same shape */ ],
  "softSkillKeywords": [ /* same shape */ ],
  "resumeSignalsWanted": [{ "signal": string, "reason": string, "priority": "high"|"medium"|"low", "evidence": string }],
  "tailoringStrategy": { "summaryFocus": string[], "projectFocus": string[], "experienceFocus": string[], "skillsToEmphasise": string[], "skillsToAvoidOveremphasising": string[] },
  "analyticsClassification": {
    "roleCategory": string,
    "industry": string,
    "confidence": number,
    "reason": string
  },
  "confidence": number,
  "warnings": string[]
}
"analyticsClassification.roleCategory" should be a human-friendly role family for dashboard grouping, such as "Software Engineering", "Investment / Finance", "Client Advisory", "Consulting", "Data / Analytics", "Product", "Marketing", "Operations", "Design / UX", "Research", "Risk / Compliance", or "Other". 
"analyticsClassification.industry" should be the employer or job industry, such as "Banking & Finance", "Technology", "Consulting", "Healthcare", "Retail", "Government", "Education", "Media", "Real Estate", "Energy", or "Other". 
Use the company, role title, responsibilities, required skills, and business context together. Do not rely on a single keyword when the job text suggests a different industry. 
Both "confidence" values are numbers from 0 to 1.`;

  const parsed = await withAiRetry(async () => {
    const response = await ai.models.generateContent({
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

  // Throws ZodError on shape mismatch → central handler maps to 400.
  return jobContextSchema.parse(parsed);
}
