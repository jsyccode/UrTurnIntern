import { z } from "zod"

const resumeBulletSchema = z.object({
  id: z.string(),
  text: z.string(),
  tags: z.array(z.string()),
  technologies: z.array(z.string()),
  metrics: z.array(z.string()),
  impact: z.string().optional(),
  evidenceNotes: z.string().optional(),
})

const educationEntrySchema = z.object({
  id: z.string(),
  institution: z.string(),
  qualification: z.string(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  grade: z.string().optional(),
  bullets: z.array(resumeBulletSchema),
})

const projectEntrySchema = z.object({
  id: z.string(),
  name: z.string(),
  technologies: z.array(z.string()),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  bullets: z.array(resumeBulletSchema),
  isIncluded: z.boolean(),
})

const experienceEntrySchema = z.object({
  id: z.string(),
  organisation: z.string(),
  role: z.string(),
  location: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  bullets: z.array(resumeBulletSchema),
  isIncluded: z.boolean(),
})

// Exported for reuse by resumeParseAiService (validating AI-parsed résumé JSON)
// and resumeController (validating create/update request bodies).
export const resumeJsonSchema = z.object({
  contact: z.object({
    fullName: z.string(),
    phone: z.string().optional(),
    email: z.string().optional(),
    linkedin: z.string().optional(),
    github: z.string().optional(),
    portfolio: z.string().optional(),
  }),
  summary: z.object({ text: z.string() }),
  education: z.array(educationEntrySchema),
  personalProjects: z.array(projectEntrySchema),
  professionalExperience: z.array(experienceEntrySchema),
  skillsInterests: z.object({
    technicalSkills: z.array(z.string()),
    tools: z.array(z.string()),
    interests: z.array(z.string()),
  }),
})

export const createResumeSchema = z.object({
  title: z.string().min(1, "Title is required").max(200),
  resumeJson: resumeJsonSchema,
  sourceDocumentId: z.string().uuid().nullish(),
})

export const updateResumeSchema = createResumeSchema.partial()
