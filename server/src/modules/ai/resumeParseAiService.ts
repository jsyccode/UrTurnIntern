import { randomUUID } from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import { env } from "../../config/env.js";
import type {
  EducationEntry,
  ExperienceEntry,
  ProjectEntry,
  ResumeBullet,
  ResumeJson,
} from "../resumes/resumeTypes.js";
import { resumeJsonSchema } from "../resumes/resumeSchema.js";
import { parseAiJson } from "./aiJsonService.js";
import { withAiRetry } from "./aiRetryService.js";

// Lazily construct the client so the server boots even without a key configured
// (mirrors jobContextAiService.getClient).
function getClient(): GoogleGenAI {
  if (!env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is not configured on the server");
  }
  return new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
}

// --- defensive coercion helpers (the model output is untrusted) ----------------
function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}
function optStr(v: unknown): string | undefined {
  return typeof v === "string" && v.trim().length > 0 ? v : undefined;
}
function strArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}
function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function normalizeBullet(raw: unknown): ResumeBullet {
  const b = (raw ?? {}) as Record<string, unknown>;
  // Allow the model to return a bare string bullet too.
  if (typeof raw === "string") {
    return { id: randomUUID(), text: raw, tags: [], technologies: [], metrics: [] };
  }
  return {
    id: randomUUID(),
    text: str(b.text),
    tags: strArray(b.tags),
    technologies: strArray(b.technologies),
    metrics: strArray(b.metrics),
    impact: optStr(b.impact),
    evidenceNotes: optStr(b.evidenceNotes),
  };
}

function normalizeEducation(raw: unknown): EducationEntry {
  const e = (raw ?? {}) as Record<string, unknown>;
  return {
    id: randomUUID(),
    institution: str(e.institution),
    qualification: str(e.qualification),
    startDate: optStr(e.startDate),
    endDate: optStr(e.endDate),
    grade: optStr(e.grade),
    bullets: asArray(e.bullets).map(normalizeBullet),
  };
}

function normalizeProject(raw: unknown): ProjectEntry {
  const p = (raw ?? {}) as Record<string, unknown>;
  return {
    id: randomUUID(),
    name: str(p.name),
    technologies: strArray(p.technologies),
    startDate: optStr(p.startDate),
    endDate: optStr(p.endDate),
    bullets: asArray(p.bullets).map(normalizeBullet),
    isIncluded: true,
  };
}

function normalizeExperience(raw: unknown): ExperienceEntry {
  const x = (raw ?? {}) as Record<string, unknown>;
  return {
    id: randomUUID(),
    organisation: str(x.organisation),
    role: str(x.role),
    location: optStr(x.location),
    startDate: optStr(x.startDate),
    endDate: optStr(x.endDate),
    bullets: asArray(x.bullets).map(normalizeBullet),
    isIncluded: true,
  };
}

// Turns the model's loose JSON into a guaranteed-valid ResumeJson: assigns fresh
// ids, defaults isIncluded, and drops anything unexpected. resumeJsonSchema.parse
// then acts as a final guard.
function normalizeResumeJson(raw: unknown): ResumeJson {
  const r = (raw ?? {}) as Record<string, unknown>;
  const contact = (r.contact ?? {}) as Record<string, unknown>;
  const summary = (r.summary ?? {}) as Record<string, unknown>;
  const skills = (r.skillsInterests ?? {}) as Record<string, unknown>;

  const normalized: ResumeJson = {
    contact: {
      fullName: str(contact.fullName),
      phone: optStr(contact.phone),
      email: optStr(contact.email),
      linkedin: optStr(contact.linkedin),
      github: optStr(contact.github),
      portfolio: optStr(contact.portfolio),
    },
    summary: { text: str(summary.text) },
    education: asArray(r.education).map(normalizeEducation),
    personalProjects: asArray(r.personalProjects).map(normalizeProject),
    professionalExperience: asArray(r.professionalExperience).map(normalizeExperience),
    skillsInterests: {
      technicalSkills: strArray(skills.technicalSkills),
      tools: strArray(skills.tools),
      interests: strArray(skills.interests),
    },
  };

  return resumeJsonSchema.parse(normalized);
}

const SYSTEM_PROMPT = [
  "You are a resume parser for a structured resume builder.",
  "Extract the resume into the exact JSON shape requested.",
  "Use ONLY information present in the resume; do not invent facts.",
  "Split each role/project's description into separate bullet objects.",
  "When a bullet mentions tools or languages, copy them into `technologies`.",
  "When a bullet contains numbers/quantified outcomes, copy them into `metrics`.",
  "Do not include id fields — they are assigned by the server.",
  "Respond with a single JSON object only — no prose, no markdown.",
].join(" ");

const SHAPE_PROMPT = `Return JSON with exactly these keys:
{
  "contact": { "fullName": string, "phone": string, "email": string, "linkedin": string, "github": string, "portfolio": string },
  "summary": { "text": string },
  "education": [{ "institution": string, "qualification": string, "startDate": string, "endDate": string, "grade": string, "bullets": [{ "text": string, "tags": string[], "technologies": string[], "metrics": string[] }] }],
  "personalProjects": [{ "name": string, "technologies": string[], "startDate": string, "endDate": string, "bullets": [{ "text": string, "tags": string[], "technologies": string[], "metrics": string[] }] }],
  "professionalExperience": [{ "organisation": string, "role": string, "location": string, "startDate": string, "endDate": string, "bullets": [{ "text": string, "tags": string[], "technologies": string[], "metrics": string[] }] }],
  "skillsInterests": { "technicalSkills": string[], "tools": string[], "interests": string[] }
}
Omit any field you cannot find rather than guessing.`;

// Parse a resume from an uploaded file (PDF, sent to Gemini natively) or pasted text.
export async function parseResumeWithAi(input: {
  buffer?: Buffer;
  mimeType?: string;
  text?: string;
}): Promise<ResumeJson> {
  const ai = getClient();

  const contents: unknown[] = [{ text: `${SHAPE_PROMPT}` }];
  if (input.buffer && input.mimeType === "application/pdf") {
    contents.push({
      inlineData: { mimeType: "application/pdf", data: input.buffer.toString("base64") },
    });
  } else {
    const text = input.text ?? input.buffer?.toString("utf-8") ?? "";
    if (text.trim().length === 0) throw new Error("No resume content provided");
    contents.push({ text: `Resume text:\n"""\n${text}\n"""` });
  }

  const parsed = await withAiRetry(async () => {
    const response = await ai.models.generateContent({
      model: env.GEMINI_MODEL,
      // The SDK accepts an array of parts; cast keeps us off its verbose Part typings.
      contents: contents as never,
      config: {
        systemInstruction: SYSTEM_PROMPT,
        temperature: 0,
        responseMimeType: "application/json",
      },
    });

    const content = response.text;
    if (!content) throw new Error("Empty AI response");
    return parseAiJson(content);
  });

  // Normalize (assign ids, default isIncluded) then validate. ZodError → 400.
  return normalizeResumeJson(parsed);
}
