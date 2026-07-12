import { z } from "zod";

// LLMs routinely emit `null` for an absent optional field (the prompt says "string|undefined", but
// Gemini returns null). A bare `z.string().optional()` REJECTS null → ZodError → the whole JD parse
// 500s and nothing is saved. Coerce null → undefined before validating so a null optional is simply
// treated as absent. (Measured: a frontend JD with no degree field nulled `fieldOfStudy` and crashed
// the entire analysis.)
const optionalString = z.preprocess((v) => (v === null ? undefined : v), z.string().optional());
const optionalBoolean = z.preprocess((v) => (v === null ? undefined : v), z.boolean().optional());

// C3: atomic requirement schema — additive, optional on existing records.
export const atomicRequirementSchema = z.object({
  label: z.string().min(1),
  tier: z.enum(["must", "preferred"]),
  importance: z.enum(["high", "medium", "low"]),
  category: z.enum(["technical", "domain", "soft_skill", "responsibility", "qualification", "other"]),
  evidenceQuote: z.string(),
  fieldOfStudy: optionalString,
  // Shared id for "X or Y or Z" alternatives — members are interchangeable, so satisfying
  // any one satisfies the group (the scorer collapses the group to its best-matched member).
  alternativeGroup: optionalString,
  // The parser's semantic read: a yes/no rule the candidate self-confirms (work auth, GPA,
  // citizenship, availability/commitment, location…) rather than a skill a résumé can demonstrate.
  // Primary routing signal for the eligibility checklist; the regex families are the backstop.
  isEligibility: optionalBoolean,
  confidence: z.number().min(0).max(1),
});

export const jobSignalSchema = z.object({
  label: z.string(),
  category: z.enum([
    "technical", "domain", "soft_skill", "responsibility", "qualification", "other",
  ]),
  importance: z.enum(["high", "medium", "low"]),
  evidence: z.string(),
  isEligibility: optionalBoolean,
});

export const analyticsClassificationSchema = z.object({
  roleCategory: z.string().min(1),
  industry: z.string().min(1),
  confidence: z.number().min(0).max(1),
  reason: z.string(),
});

// Validates the JSON returned by the AI. Keep in sync with JobContext in jobContextTypes.ts.
export const jobContextSchema = z.object({
  // C3: atomic requirements — optional so old cached context_json still parses.
  requirements: z.array(atomicRequirementSchema).optional(),
  roleSummary: z.string(),
  roleCategory: z.enum([
    "frontend", "backend", "fullstack", "data",
    "ai_ml", "product", "operations", "other", "unknown",
  ]),
  seniority: z.enum(["internship", "graduate", "junior", "unknown"]),
  requiredSkills: z.array(jobSignalSchema),
  preferredSkills: z.array(jobSignalSchema),
  technicalKeywords: z.array(jobSignalSchema),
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
