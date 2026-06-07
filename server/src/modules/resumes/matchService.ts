import type { ExperienceEntry, ProjectEntry, ResumeJson } from "./resumeTypes.js";
import type { JobContext } from "../jobContexts/jobContextTypes.js";

export type SectionMatch = {
  sectionType: "professional_experience" | "personal_project";
  sectionItemId: string;
  title: string;
  matchScore: number;
  matchedSignals: string[];
  recommendation: string;
};

export type MatchAnalysis = {
  overallMatchScore: number;
  sectionMatches: SectionMatch[];
  strongMatches: string[];
  missingSignals: string[];
  recommendedActions: string[];
};

function includesTerm(haystack: string[], term: string): boolean {
  return haystack.some((h) => h.includes(term) || term.includes(h));
}

function collectResumeTerms(resume: ResumeJson): string[] {
  const all: string[] = [];

  for (const exp of resume.professionalExperience) {
    if (!exp.isIncluded) continue;
    for (const b of exp.bullets) {
      all.push(...b.text.toLowerCase().split(/\s+/).filter((w) => w.length > 3));
      all.push(...b.technologies.map((t) => t.toLowerCase()));
      all.push(...b.tags.map((t) => t.toLowerCase()));
    }
  }
  for (const proj of resume.personalProjects) {
    if (!proj.isIncluded) continue;
    all.push(...proj.technologies.map((t) => t.toLowerCase()));
    for (const b of proj.bullets) {
      all.push(...b.text.toLowerCase().split(/\s+/).filter((w) => w.length > 3));
      all.push(...b.technologies.map((t) => t.toLowerCase()));
    }
  }
  all.push(...resume.skillsInterests.technicalSkills.map((s) => s.toLowerCase()));
  all.push(...resume.skillsInterests.tools.map((s) => s.toLowerCase()));

  return Array.from(new Set(all));
}

function scoreEntry(
  text: string,
  techs: string[],
  terms: string[]
): { score: number; matched: string[] } {
  let score = 0;
  const matched: string[] = [];
  for (const term of terms) {
    const t = term.toLowerCase();
    if (text.includes(t)) {
      score += 2;
      matched.push(term);
    }
    if (includesTerm(techs, t)) {
      score += 3;
      if (!matched.includes(term)) matched.push(term);
    }
  }
  return { score: Math.min(100, score), matched };
}

function experienceText(exp: ExperienceEntry): string {
  return exp.bullets.map((b) => b.text.toLowerCase()).join(" ");
}
function experienceTechs(exp: ExperienceEntry): string[] {
  return exp.bullets.flatMap((b) => b.technologies.map((t) => t.toLowerCase()));
}
function projectText(proj: ProjectEntry): string {
  return proj.bullets.map((b) => b.text.toLowerCase()).join(" ");
}

export function matchResumeToJobContext(
  resume: ResumeJson,
  jobContext: JobContext
): MatchAnalysis {
  const required = jobContext.requiredSkills.map((s) => s.label.toLowerCase());
  const preferred = jobContext.preferredSkills.map((s) => s.label.toLowerCase());
  const technical = jobContext.technicalKeywords.map((s) => s.label.toLowerCase());
  const resumeTerms = collectResumeTerms(resume);

  const strongMatches: string[] = [];
  const missingSignals: string[] = [];
  let raw = 0;

  for (const term of required) {
    if (includesTerm(resumeTerms, term)) {
      raw += 3;
      strongMatches.push(term);
    } else {
      missingSignals.push(term);
    }
  }
  for (const term of preferred) {
    if (includesTerm(resumeTerms, term)) {
      raw += 2;
      strongMatches.push(term);
    } else {
      missingSignals.push(term);
    }
  }
  for (const term of technical) {
    if (includesTerm(resumeTerms, term)) raw += 2;
  }

  const overallMatchScore = Math.round(Math.min(100, Math.max(0, raw / 1.5)));

  const sectionTerms = [...required, ...technical];
  const sectionMatches: SectionMatch[] = [];

  for (const exp of resume.professionalExperience) {
    if (!exp.isIncluded) continue;
    const { score, matched } = scoreEntry(
      experienceText(exp),
      experienceTechs(exp),
      sectionTerms
    );
    sectionMatches.push({
      sectionType: "professional_experience",
      sectionItemId: exp.id,
      title: `${exp.organisation} — ${exp.role}`,
      matchScore: score,
      matchedSignals: matched,
      recommendation: score > 70 ? "Strong match" : "Consider tailoring",
    });
  }
  for (const proj of resume.personalProjects) {
    if (!proj.isIncluded) continue;
    const { score, matched } = scoreEntry(
      projectText(proj),
      proj.technologies.map((t) => t.toLowerCase()),
      technical
    );
    sectionMatches.push({
      sectionType: "personal_project",
      sectionItemId: proj.id,
      title: proj.name,
      matchScore: score,
      matchedSignals: matched,
      recommendation: score > 60 ? "Good match" : "Include only if relevant",
    });
  }

  sectionMatches.sort((a, b) => b.matchScore - a.matchScore);

  const recommendedActions: string[] = [];
  if (missingSignals.length > 0) {
    recommendedActions.push(
      `Address missing signals where truthful: ${missingSignals.slice(0, 5).join(", ")}`
    );
  }
  const weak = sectionMatches.filter((s) => s.matchScore < 40);
  if (weak.length > 0) {
    recommendedActions.push(`Tailor low-scoring sections, e.g. "${weak[0]!.title}"`);
  }
  if (sectionMatches.every((s) => s.matchScore <= 70)) {
    recommendedActions.push("Tailor your strongest experience to the required skills");
  }

  return {
    overallMatchScore,
    sectionMatches,
    strongMatches: Array.from(new Set(strongMatches)),
    missingSignals: Array.from(new Set(missingSignals)),
    recommendedActions,
  };
}
