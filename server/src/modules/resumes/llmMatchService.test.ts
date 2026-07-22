// Unit tests for the pure, network-free parts of the résumé↔JD scoring engine —
// grounding/regression guards, duration capping, cache-key stability, and the
// exam-style marking scheme. No Gemini calls or Supabase access anywhere here;
// callJudge/loadVerdict/saveVerdict are deliberately out of scope (they're thin
// I/O wrappers, not logic worth unit testing).
// Run with the built-in Node test runner: `npm test`.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  normaliseSection,
  resumeToText,
  groundVerdicts,
  capDurationBoundedVerdicts,
  preserveMetVerdicts,
  preserveGapVerdicts,
  requirementCacheKeys,
  scoreFromVerdicts,
} from "./llmMatchService.js";
import type { Judged } from "./llmMatchService.js";
import type { Requirement, UserLedger, PriorVerdict } from "./matchService.js";
import type { ResumeJson } from "./resumeTypes.js";

function req(overrides: Partial<Requirement> = {}): Requirement {
  return {
    key: "k1",
    label: "Requirement",
    importance: "medium",
    weight: 1,
    origin: "preferred",
    category: "technical",
    evidence: "",
    ...overrides,
  };
}

function judged(overrides: Partial<Judged> = {}): Judged {
  return { verdict: "missing", reason: "", section: "none", evidence: "", ...overrides };
}

function bullet(text: string) {
  return { id: "b1", text, tags: [], technologies: [], metrics: [] };
}

function buildResume(overrides: Partial<ResumeJson> = {}): ResumeJson {
  return {
    contact: { fullName: "Jane Doe" },
    summary: { text: "" },
    education: [],
    personalProjects: [],
    professionalExperience: [],
    skillsInterests: { technicalSkills: [], tools: [], interests: [] },
    ...overrides,
  };
}

describe("normaliseSection", () => {
  test("passes a canonical token through unchanged", () => {
    assert.equal(normaliseSection("skills"), "skills");
  });

  test("maps human labels the judge tends to drift to onto canonical tokens", () => {
    assert.equal(normaliseSection("Professional Experience"), "experience");
    assert.equal(normaliseSection("Personal Projects"), "project");
    assert.equal(normaliseSection("Skills & Interests"), "skills");
    assert.equal(normaliseSection("Academic Background"), "education");
  });

  test("falls back to none for unrecognisable text instead of throwing", () => {
    assert.equal(normaliseSection("hobbies"), "none");
  });
});

describe("resumeToText", () => {
  test("joins only the non-empty sections, in canonical order", () => {
    const resume = buildResume({
      summary: { text: "Aspiring engineer" },
      skillsInterests: { technicalSkills: ["Python"], tools: [], interests: [] },
    });
    const text = resumeToText(resume);
    assert.equal(text, "SUMMARY: Aspiring engineer\nSKILLS: Technical: Python");
  });

  test("omits every section that has no content", () => {
    const resume = buildResume({ summary: { text: "Only summary" } });
    assert.equal(resumeToText(resume), "SUMMARY: Only summary");
  });

  test("truncates the serialised résumé at MAX_RESUME_CHARS", () => {
    const resume = buildResume({
      professionalExperience: [
        {
          id: "e1",
          organisation: "Acme",
          role: "Intern",
          bullets: [bullet("x".repeat(7000))],
          isIncluded: true,
        },
      ],
    });
    assert.equal(resumeToText(resume).length, 6000);
  });
});

describe("groundVerdicts", () => {
  test("passes through a verdict whose cited evidence is physically present", () => {
    const resume = buildResume({ skillsInterests: { technicalSkills: ["Python", "SQL"], tools: [], interests: [] } });
    const text = resumeToText(resume);
    const out = groundVerdicts([req()], [judged({ verdict: "met", evidence: "Python" })], resume, text);
    assert.equal(out[0]!.verdict, "met");
  });

  test("demotes a hallucinated snippet that never appears in the résumé", () => {
    const resume = buildResume();
    const text = resumeToText(resume);
    const out = groundVerdicts([req()], [judged({ verdict: "met", evidence: "Kubernetes" })], resume, text);
    assert.equal(out[0]!.verdict, "missing");
    assert.equal(out[0]!.evidence, "");
  });

  test("demotes a non-qualification competency whose only evidence is the degree header line", () => {
    const resume = buildResume({
      education: [{ id: "ed1", institution: "NUS", qualification: "BSc Computer Science", bullets: [] }],
    });
    const text = resumeToText(resume);
    const out = groundVerdicts(
      [req({ category: "technical" })],
      [judged({ verdict: "met", evidence: "BSc Computer Science" })],
      resume,
      text
    );
    assert.equal(out[0]!.verdict, "missing");
  });

  test("does not demote an actual qualification requirement citing the degree header", () => {
    const resume = buildResume({
      education: [{ id: "ed1", institution: "NUS", qualification: "BSc Computer Science", bullets: [] }],
    });
    const text = resumeToText(resume);
    const out = groundVerdicts(
      [req({ category: "qualification" })],
      [judged({ verdict: "met", evidence: "BSc Computer Science" })],
      resume,
      text
    );
    assert.equal(out[0]!.verdict, "met");
  });

  test("leaves a missing verdict untouched regardless of its evidence field", () => {
    const resume = buildResume();
    const out = groundVerdicts(
      [req()],
      [judged({ verdict: "missing", evidence: "anything" })],
      resume,
      resumeToText(resume)
    );
    assert.equal(out[0]!.verdict, "missing");
  });

  test("does not credit a short skill token that only appears buried inside a longer word", () => {
    const resume = buildResume({
      education: [{ id: "ed1", institution: "NUS", qualification: "Bachelor of Science", bullets: [] }],
    });
    const text = resumeToText(resume);
    const out = groundVerdicts([req({ category: "technical" })], [judged({ verdict: "met", evidence: "R" })], resume, text);
    assert.equal(out[0]!.verdict, "missing");
  });

  test("still grounds a genuine standalone short skill token", () => {
    const resume = buildResume({ skillsInterests: { technicalSkills: ["R", "Python"], tools: [], interests: [] } });
    const text = resumeToText(resume);
    const out = groundVerdicts([req({ category: "technical" })], [judged({ verdict: "met", evidence: "R" })], resume, text);
    assert.equal(out[0]!.verdict, "met");
  });
});

describe("capDurationBoundedVerdicts", () => {
  test("caps a duration-bounded met verdict down to partial", () => {
    const out = capDurationBoundedVerdicts([req({ durationBounded: true })], [judged({ verdict: "met" })]);
    assert.equal(out[0]!.verdict, "partial");
    assert.match(out[0]!.reason, /Capped at partial/);
  });

  test("leaves a duration-bounded partial verdict unchanged", () => {
    const out = capDurationBoundedVerdicts([req({ durationBounded: true })], [judged({ verdict: "partial" })]);
    assert.equal(out[0]!.verdict, "partial");
  });

  test("leaves a non-duration-bounded met verdict unchanged", () => {
    const out = capDurationBoundedVerdicts([req({ durationBounded: false })], [judged({ verdict: "met" })]);
    assert.equal(out[0]!.verdict, "met");
  });
});

describe("preserveMetVerdicts", () => {
  test("is a no-op with no prior verdicts", () => {
    const out = preserveMetVerdicts([req({ key: "k1" })], [judged({ verdict: "partial" })], "some text");
    assert.equal(out[0]!.verdict, "partial");
  });

  test("restores a prior match whose cited evidence is still physically present", () => {
    const priors: PriorVerdict[] = [{ key: "k1", state: "explicit", evidence: "Built with React" }];
    const out = preserveMetVerdicts(
      [req({ key: "k1" })],
      [judged({ verdict: "partial" })], // wobbled down on re-roll
      "PROJECT: Built with React and Node",
      priors
    );
    assert.equal(out[0]!.verdict, "met");
  });

  test("does not restore once the previously-cited evidence is gone", () => {
    const priors: PriorVerdict[] = [{ key: "k1", state: "explicit", evidence: "Built with React" }];
    const out = preserveMetVerdicts(
      [req({ key: "k1" })],
      [judged({ verdict: "partial" })],
      "PROJECT: Rebuilt with Vue only",
      priors
    );
    assert.equal(out[0]!.verdict, "partial");
  });

  test("defers to the user ledger instead of restoring when it has already overridden this key", () => {
    const priors: PriorVerdict[] = [{ key: "k1", state: "explicit", evidence: "React", userVerdict: "rejected" }];
    const out = preserveMetVerdicts([req({ key: "k1" })], [judged({ verdict: "missing" })], "PROJECT: React", priors);
    assert.equal(out[0]!.verdict, "missing");
  });
});

describe("preserveGapVerdicts", () => {
  test("is a no-op without previousResumeText or priorVerdicts", () => {
    const out = preserveGapVerdicts([req({ key: "k1" })], [judged({ verdict: "met", evidence: "React" })], undefined, undefined);
    assert.equal(out[0]!.verdict, "met");
  });

  test("reverts an upgrade whose cited evidence already existed in the previous résumé", () => {
    const priors: PriorVerdict[] = [{ key: "k1", state: "missing" }];
    const out = preserveGapVerdicts(
      [req({ key: "k1" })],
      [judged({ verdict: "met", evidence: "React" })],
      "PROJECT: Built with React",
      priors
    );
    assert.equal(out[0]!.verdict, "missing");
  });

  test("accepts an upgrade whose cited evidence is genuinely new since the last analysis", () => {
    const priors: PriorVerdict[] = [{ key: "k1", state: "missing" }];
    const out = preserveGapVerdicts(
      [req({ key: "k1" })],
      [judged({ verdict: "met", evidence: "React" })],
      "PROJECT: Built with plain JavaScript",
      priors
    );
    assert.equal(out[0]!.verdict, "met");
  });

  test("never touches a requirement whose prior verdict was already a match (preserveMetVerdicts' job)", () => {
    const priors: PriorVerdict[] = [{ key: "k1", state: "explicit", evidence: "React" }];
    const out = preserveGapVerdicts(
      [req({ key: "k1" })],
      [judged({ verdict: "missing" })],
      "PROJECT: something else",
      priors
    );
    assert.equal(out[0]!.verdict, "missing");
  });
});

describe("requirementCacheKeys", () => {
  test("is deterministic for identical inputs", () => {
    const resume = buildResume({ summary: { text: "Aspiring engineer" } });
    const text = resumeToText(resume);
    const reqs = [req({ key: "k1" })];
    assert.deepEqual(requirementCacheKeys(reqs, resume, text), requirementCacheKeys(reqs, resume, text));
  });

  test("pins a prior MET verdict's key to its evidence section, unaffected by edits elsewhere", () => {
    const resumeA = buildResume({
      summary: { text: "Aspiring engineer" },
      skillsInterests: { technicalSkills: ["Python"], tools: [], interests: [] },
    });
    const resumeB = buildResume({
      summary: { text: "Completely different summary" }, // edited section
      skillsInterests: { technicalSkills: ["Python"], tools: [], interests: [] }, // evidence section untouched
    });
    const reqs = [req({ key: "k1" })];
    const priors: PriorVerdict[] = [{ key: "k1", state: "explicit", section: "skills" }];
    const keysA = requirementCacheKeys(reqs, resumeA, resumeToText(resumeA), priors);
    const keysB = requirementCacheKeys(reqs, resumeB, resumeToText(resumeB), priors);
    assert.deepEqual(keysA, keysB);
  });

  test("re-keys a prior gap on the whole résumé, so any edit changes its key", () => {
    const resumeA = buildResume({ summary: { text: "Version one" } });
    const resumeB = buildResume({ summary: { text: "Version two" } });
    const reqs = [req({ key: "k1" })];
    const priors: PriorVerdict[] = [{ key: "k1", state: "missing" }];
    const keysA = requirementCacheKeys(reqs, resumeA, resumeToText(resumeA), priors);
    const keysB = requirementCacheKeys(reqs, resumeB, resumeToText(resumeB), priors);
    assert.notDeepEqual(keysA, keysB);
  });
});

describe("scoreFromVerdicts", () => {
  test("caps a would-be strong band to moderate when a high-importance must-have is missing", () => {
    const reqs = ["a", "b", "c", "d"].map((key) =>
      req({ key, weight: 1, origin: "required", importance: "high" })
    );
    const j = [judged({ verdict: "met" }), judged({ verdict: "met" }), judged({ verdict: "met" }), judged({ verdict: "missing" })];
    const result = scoreFromVerdicts(reqs, j);
    assert.equal(result.overallMatchScore, 75);
    assert.equal(result.band, "moderate"); // would be "strong" at 75, but a must-have gap caps it
  });

  test("awards a strong band and a perfect score when every requirement is met", () => {
    const reqs = [req({ key: "a", weight: 1 }), req({ key: "b", weight: 1 })];
    const j = [judged({ verdict: "met" }), judged({ verdict: "met" })];
    const result = scoreFromVerdicts(reqs, j);
    assert.equal(result.overallMatchScore, 100);
    assert.equal(result.band, "strong");
  });

  test("collapses an alternative group into one displayed row, crediting the best member", () => {
    const reqs = [
      req({ key: "a", label: "Go", weight: 1, alternativeGroup: "lang" }),
      req({ key: "b", label: "Rust", weight: 1, alternativeGroup: "lang" }),
    ];
    const j = [judged({ verdict: "missing" }), judged({ verdict: "met" })];
    const result = scoreFromVerdicts(reqs, j);
    assert.equal(result.requirementRows?.length, 1);
    assert.equal(result.requirementRows?.[0]!.state, "explicit");
  });

  test("an accepted ledger entry overrides a missing verdict to full credit", () => {
    const ledger: UserLedger = new Map([["a", { verdict: "accepted" }]]);
    const result = scoreFromVerdicts([req({ key: "a", weight: 1 })], [judged({ verdict: "missing" })], ledger);
    assert.equal(result.overallMatchScore, 100);
    assert.equal(result.requirementRows?.[0]!.userVerdict, "accepted");
  });

  test("sorts requirement rows with required must-haves before preferred ones among equal gaps", () => {
    const reqs = [req({ key: "a", origin: "preferred", weight: 1 }), req({ key: "b", origin: "required", weight: 1 })];
    const j = [judged({ verdict: "missing" }), judged({ verdict: "missing" })];
    const result = scoreFromVerdicts(reqs, j);
    assert.equal(result.requirementRows?.[0]!.key, "b");
  });
});
