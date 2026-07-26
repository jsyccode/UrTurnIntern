import assert from 'node:assert/strict'
import test from 'node:test'
import { buildScoringViewModel } from '../src/features/resumeBuilder/scoringViewModel.ts'
import type { MatchAnalysis, RequirementRow } from '../src/features/resumeBuilder/types.ts'
import { createEmptyResume } from '../src/features/resumes/types.ts'

function row(overrides: Partial<RequirementRow> & Pick<RequirementRow, 'key' | 'category' | 'origin' | 'state' | 'mark' | 'credit'>): RequirementRow {
  return {
    label: overrides.key,
    importance: 'high',
    weight: overrides.mark,
    evidenceQuote: '',
    ...overrides,
  }
}

test('buildScoringViewModel returns null when there is no analysis yet', () => {
  assert.equal(buildScoringViewModel(null), null)
})

test('overall score is clamped into 0-100 and rounded', () => {
  const base: MatchAnalysis = {
    overallMatchScore: 0,
    strongMatches: [],
    missingSignals: [],
    recommendedActions: [],
    requirementRows: [],
  }
  assert.equal(buildScoringViewModel({ ...base, overallMatchScore: 62.4 })!.overallScore, 62)
  assert.equal(buildScoringViewModel({ ...base, overallMatchScore: 150 })!.overallScore, 100)
  assert.equal(buildScoringViewModel({ ...base, overallMatchScore: -10 })!.overallScore, 0)
})

test('an analysis with no band defaults to the "low" status band', () => {
  const vm = buildScoringViewModel({
    overallMatchScore: 10,
    strongMatches: [],
    missingSignals: [],
    recommendedActions: [],
    requirementRows: [],
  })
  assert.equal(vm!.status, 'low')
  assert.equal(vm!.statusLabel, 'Low match')
})

// A resume with professional experience (but no projects) so the DOMAIN/RESPONSIBILITY fallback
// routes to "professionalExperience" rather than "personalProjects" or "skillsInterests"
// (see experienceFirst in scoringViewModel.ts).
const resumeWithExperience = (() => {
  const resume = createEmptyResume('Test Candidate')
  resume.professionalExperience = [
    {
      id: 'exp-1',
      organisation: 'Acme Corp',
      role: 'Software Intern',
      bullets: [],
      isIncluded: true,
    },
  ]
  return resume
})()

test('buildScoringViewModel partitions requirements, routes sections, and reconciles the breakdown', () => {
  const rows: RequirementRow[] = [
    // Met must-have, technical, evidence explicitly grounded in experience.
    row({ key: 'r1', label: 'React', category: 'technical', origin: 'required', state: 'explicit', mark: 40, credit: 1, evidenceSection: 'experience' }),
    // Missing must-have, technical, no grounded section -> falls back to Skills.
    row({ key: 'r2', label: 'Node.js', category: 'technical', origin: 'required', state: 'missing', mark: 20, credit: 0 }),
    // Partial (weak) nice-to-have, domain -> fallback routes to Professional Experience
    // because the resume has experience entries.
    row({ key: 'r3', label: 'Distributed systems', category: 'domain', origin: 'preferred', state: 'partial', mark: 15, credit: 0.5 }),
    // Met must-have, qualification, evidence grounded in education.
    row({ key: 'r4', label: 'Bachelor degree', category: 'qualification', origin: 'required', state: 'demonstrated', mark: 15, credit: 1, evidenceSection: 'education' }),
    // Met nice-to-have, soft skill -> fallback routes to Skills.
    row({ key: 'r5', label: 'Communication', category: 'soft_skill', origin: 'preferred', state: 'explicit', mark: 5, credit: 1 }),
    // Missing must-have, qualification -> fallback ALWAYS routes qualification to Education.
    row({ key: 'r6', label: 'GPA 3.5', category: 'qualification', origin: 'required', state: 'missing', mark: 5, credit: 0 }),
    // Missing nice-to-have the user has rejected ("I don't have this") -> excluded from tailoring.
    row({ key: 'r7', label: 'Kubernetes', category: 'other', origin: 'preferred', state: 'missing', mark: 0, credit: 0, userVerdict: 'rejected' }),
    // A second met technical row (origin "technical") to exercise breakdown sort-by-points.
    row({ key: 'r8', label: 'TypeScript', category: 'technical', origin: 'technical', state: 'demonstrated', mark: 10, credit: 1, evidenceSection: 'experience' }),
  ]

  const analysis: MatchAnalysis = {
    overallMatchScore: 62.4,
    strongMatches: [],
    missingSignals: [],
    recommendedActions: [],
    band: 'moderate',
    requirementRows: rows,
    eligibilityChecks: [{ family: 'work_auth', label: 'Authorised to work in Singapore', evidence: '' }],
    ungradedCount: 2,
  }

  const vm = buildScoringViewModel(analysis, resumeWithExperience)!

  // ── Headline ──
  assert.equal(vm.overallScore, 62)
  assert.equal(vm.status, 'good')
  assert.equal(vm.statusLabel, 'Moderate match')
  assert.equal(vm.eligibilityChecks.length, 1)
  assert.equal(vm.ungradedCount, 2)

  // ── Must-have partition (origin === 'required' only: r1, r2, r4, r6) ──
  assert.equal(vm.mustHavesTotal, 4)
  assert.equal(vm.mustHavesMet, 2)
  assert.deepEqual(vm.missingMustHaves.map((i) => i.reqKey).sort(), ['r2', 'r6'])

  // ── Missing nice-to-haves: missing AND not required (r7 only; r3 is weak, not missing) ──
  assert.deepEqual(vm.missingNiceToHaves.map((i) => i.reqKey), ['r7'])

  // ── Weak / strong matches ──
  assert.deepEqual(vm.weakMatches.map((i) => i.reqKey), ['r3'])
  assert.deepEqual(vm.strongMatches.map((i) => i.reqKey).sort(), ['r1', 'r4', 'r5', 'r8'])

  // ── Section routing ──
  const sectionOf = (key: string) => vm.strongMatches.concat(vm.weakMatches, vm.missingMustHaves, vm.missingNiceToHaves)
    .find((i) => i.reqKey === key)?.section
  assert.equal(sectionOf('r1'), 'professionalExperience') // direct: evidenceSection 'experience'
  assert.equal(sectionOf('r4'), 'education') // direct: evidenceSection 'education'
  assert.equal(sectionOf('r2'), 'skillsInterests') // fallback: technical -> skills
  assert.equal(sectionOf('r5'), 'skillsInterests') // fallback: soft_skill -> skills
  assert.equal(sectionOf('r3'), 'professionalExperience') // fallback: domain + resume has experience
  assert.equal(sectionOf('r6'), 'education') // fallback: qualification always -> education
  assert.equal(sectionOf('r7'), 'skillsInterests') // fallback: 'other' -> skills

  // ── Tailoring groups: only non-met, non-rejected items (r2, r3, r6) -- r7 is rejected so excluded ──
  const bySection = new Map(vm.tailoringBySection.map((g) => [g.section, g.items.map((i) => i.reqKey)]))
  assert.deepEqual(bySection.get('education'), ['r6'])
  assert.deepEqual(bySection.get('professionalExperience'), ['r3'])
  assert.deepEqual(bySection.get('skillsInterests'), ['r2'])
  assert.equal(bySection.has('summary'), false)
  assert.equal(bySection.has('personalProjects'), false)

  // ── Breakdown: mutually-exclusive buckets that reconcile to totals ──
  const breakdownById = new Map(vm.breakdown.map((g) => [g.id, g]))

  const technical = breakdownById.get('technical')!
  assert.equal(technical.maxPoints, 70) // r1(40) + r2(20) + r8(10)
  assert.equal(technical.points, 50) // 40*1 + 20*0 + 10*1
  assert.equal(technical.coverage, 71) // round(100 * 50/70)
  // Sorted met-first (highest points first), then missing: r1(40) before r8(10) before r2(missing).
  assert.deepEqual(technical.items.map((i) => i.reqKey), ['r1', 'r8', 'r2'])

  const experience = breakdownById.get('experience')!
  assert.equal(experience.maxPoints, 15)
  assert.equal(experience.points, 7.5)
  assert.equal(experience.coverage, 50)

  const education = breakdownById.get('education')!
  assert.equal(education.maxPoints, 20) // r4(15) + r6(5)
  assert.equal(education.points, 15)
  assert.equal(education.coverage, 75)
  assert.deepEqual(education.items.map((i) => i.reqKey), ['r4', 'r6'])

  const soft = breakdownById.get('soft')!
  assert.equal(soft.maxPoints, 5)
  assert.equal(soft.coverage, 100)

  // A bucket whose only row scored zero marks (maxPoints === 0) reports 0% coverage rather than NaN.
  const other = breakdownById.get('other')!
  assert.equal(other.maxPoints, 0)
  assert.equal(other.coverage, 0)

  // ── Summary text reflects the must-have gap and the single partial match ──
  assert.equal(
    vm.summary,
    'Solid fit with room to sharpen. You meet 2 of 4 must-have requirements. 1 partial match can be improved with AI tailoring.'
  )
})
