import { z } from "zod";

export const jobSignalSchema = z.object({
  label: z.string(),
  category: z.enum([
    "technical", "domain", "soft_skill", "responsibility", "qualification", "other",
  ]),
  importance: z.enum(["high", "medium", "low"]),
  evidence: z.string(),
});

export const resumeSignalSchema = z.object({
  signal: z.string(),
  reason: z.string(),
  priority: z.enum(["high", "medium", "low"]),
  evidence: z.string(),
});

export const tailoringStrategySchema = z.object({
  summaryFocus: z.array(z.string()),
  projectFocus: z.array(z.string()),
  experienceFocus: z.array(z.string()),
  skillsToEmphasise: z.array(z.string()),
  skillsToAvoidOveremphasising: z.array(z.string()),
});

export const analyticsClassificationSchema = z.object({
  roleCategory: z.string().min(1),
  industry: z.string().min(1),
  confidence: z.number().min(0).max(1),
  reason: z.string(),
});

// Validates the JSON returned by the AI. Keep in sync with JobContext in jobContextTypes.ts.
export const jobContextSchema = z.object({
  roleSummary: z.string(),
  roleCategory: z.enum([
    "frontend", "backend", "fullstack", "data",
    "ai_ml", "product", "operations", "other", "unknown",
  ]),
  seniority: z.enum(["internship", "graduate", "junior", "unknown"]),
  responsibilities: z.array(jobSignalSchema),
  requiredSkills: z.array(jobSignalSchema),
  preferredSkills: z.array(jobSignalSchema),
  technicalKeywords: z.array(jobSignalSchema),
  softSkillKeywords: z.array(jobSignalSchema),
  resumeSignalsWanted: z.array(resumeSignalSchema),
  tailoringStrategy: tailoringStrategySchema,
  analyticsClassification: analyticsClassificationSchema.default({
    roleCategory: "Other",
    industry: "Unknown industry",
    confidence: 0,
    reason: "No analytics classification available.",
  }),
  confidence: z.number().min(0).max(1),
  warnings: z.array(z.string()),
});

// Request body for POST /api/job-contexts/:applicationId
export const analyzeJobSchema = z.object({
  sourceUrl: z.string().url().nullish(),
  pastedJobDescription: z.string().min(50, "Job description too short"),
});
