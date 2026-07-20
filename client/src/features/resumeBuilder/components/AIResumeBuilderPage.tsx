import { useEffect, useState } from 'react'
import { ArrowLeft, Files } from 'lucide-react'
import { api } from '@/lib/api'
import { useResume } from '@/features/resumes/hooks/useResume'
import { useResumes } from '@/features/resumes/hooks/useResumes'
import { useApplications } from '@/features/applications/hooks/useApplications'
import { useJobContext } from '@/features/applications/hooks/useJobContext'
import { ResumePreview } from '@/features/resumes/components/ResumePreview'
import { JobMatchAnalysis } from '@/features/resumeBuilder/components/JobMatchAnalysis'
import type { MatchAnalysis } from '@/features/resumeBuilder/types'
import type { ResumeJson } from '@/features/resumes/types'
import { ThemeSwitcher } from '@/components/theme/ThemeSwitcher'
import { AppLogo } from '@/components/AppLogo'
import { Button } from '@/components/ui/button'

interface AIResumeBuilderPageProps {
  accessToken: string
  onBack: () => void
  onOpenResumes: () => void
  // Optional: when opened for a specific resume from the library. If absent, a
  // picker is shown (e.g. when opened from the Kanban topbar).
  resumeId?: string | null
}

const SECTIONS = [
  { key: 'summary', label: 'Summary' },
  { key: 'education', label: 'Education' },
  { key: 'personalProjects', label: 'Personal Projects' },
  { key: 'professionalExperience', label: 'Professional Experience' },
  { key: 'skillsInterests', label: 'Skills & Interests' },
] as const
type SectionKey = (typeof SECTIONS)[number]['key']

// AI tailoring (Phase 4) is deferred — the buttons render but do nothing yet.
function TailorButton({ variant = 'plain', label = 'Tailor' }: { variant?: 'plain' | 'primary'; label?: string }) {
  const base = 'text-xs px-2.5 py-1 rounded-md border cursor-not-allowed opacity-60'
  const styles =
    variant === 'primary'
      ? 'bg-app-accent text-white border-app-accent'
      : 'border-app-border text-app-muted'
  return (
    <Button type="button" variant="ghost" disabled title="AI tailoring — coming in a later phase" className={`h-auto w-auto ${base} ${styles}`}>
      {label}
    </Button>
  )
}

export function AIResumeBuilderPage({ accessToken, onBack, onOpenResumes, resumeId }: AIResumeBuilderPageProps) {
  const { resumes } = useResumes(accessToken)
  const { applications } = useApplications(accessToken)
  const [pickedResumeId, setPickedResumeId] = useState('')
  const effectiveResumeId = resumeId ?? (pickedResumeId || null)

  const { resume, loading } = useResume(effectiveResumeId, accessToken)
  const [applicationId, setApplicationId] = useState('')
  const [activeSection, setActiveSection] = useState<SectionKey>('professionalExperience')

  // Job context for the chosen target (null token => no fetch when none selected).
  const { jobContext } = useJobContext(applicationId, applicationId ? accessToken : null)
  const jobReady = jobContext?.status === 'ready'

  // Application Fit (deterministic match analysis) — auto-runs when a resume and a
  // target with a ready job context are selected.
  const [analysis, setAnalysis] = useState<MatchAnalysis | null>(null)
  const [fitLoading, setFitLoading] = useState(false)
  const [fitError, setFitError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    const run = async () => {
      if (!effectiveResumeId || !applicationId || !jobReady) {
        if (active) {
          setAnalysis(null)
          setFitError(null)
        }
        return
      }
      setFitLoading(true)
      setFitError(null)
      try {
        const data = await api<{ analysis: MatchAnalysis }>(
          `/api/resumes/${effectiveResumeId}/match-analysis`,
          { method: 'POST', accessToken, body: { applicationId } }
        )
        if (active) setAnalysis(data.analysis)
      } catch (err) {
        if (active) setFitError(err instanceof Error ? err.message : 'Failed to analyze fit')
      } finally {
        if (active) setFitLoading(false)
      }
    }
    void run()
    return () => {
      active = false
    }
  }, [effectiveResumeId, applicationId, jobReady, accessToken])

  const topbarActions = (
    <div className="flex items-center gap-2">
      <ThemeSwitcher />
      <Button
        type="button"
        variant="ghost"
        onClick={onOpenResumes}
        className="h-auto w-auto inline-flex items-center gap-1.5 rounded-lg border border-app-border px-3 py-1.5 text-xs text-app-body transition-colors hover:bg-app-soft"
      >
        <Files size={14} />
        <span className="hidden sm:inline">Resume library</span>
        <span className="sm:hidden">Resumes</span>
      </Button>
    </div>
  )

  const topbarTitle = (title: string, subtitle: string) => (
    <div className="flex min-w-0 items-center gap-2">
      <Button
        type="button"
        variant="ghost"
        onClick={onBack}
        className="h-8 w-8 grid shrink-0 place-items-center rounded-lg text-app-muted transition-colors hover:bg-app-soft hover:text-app-ink"
        aria-label="Back to applications"
        title="Back to applications"
      >
        <ArrowLeft size={16} />
      </Button>
      <AppLogo size={28} />
      <div className="min-w-0">
        <span className="block truncate text-sm font-semibold text-app-ink">{title}</span>
        <span className="hidden text-[10px] text-app-faint sm:block">{subtitle}</span>
      </div>
    </div>
  )

  // No resume chosen yet → show a picker (preserves the Kanban-topbar entry point).
  if (!effectiveResumeId) {
    return (
      <div className="min-h-screen app-page">
        <div className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-app-border bg-app-panel/90 px-5 backdrop-blur-xl">
          {topbarTitle('AI Resume Builder', 'Choose a resume to begin')}
          {topbarActions}
        </div>
        <div className="p-8 max-w-md mx-auto">
          <label className="block text-xs font-medium text-app-muted mb-1">Choose a resume to open</label>
          <select
            value={pickedResumeId}
            onChange={(e) => setPickedResumeId(e.target.value)}
            className="w-full border border-app-border rounded-lg px-3 py-2 text-sm"
          >
            <option value="">Select a resume…</option>
            {resumes.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
          </select>
          {resumes.length === 0 && (
            <p className="mt-2 text-xs text-app-muted">No resumes yet — create one in the Resumes library first.</p>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen app-page flex flex-col">
      {/* Top bar */}
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-app-border bg-app-panel/90 px-5 backdrop-blur-xl">
        <div className="flex items-center gap-4 min-w-0">
          {topbarTitle(resume?.title ?? 'Resume', 'AI Resume Builder')}
          <div className="flex items-center gap-2">
            <span className="text-xs text-app-faint">Target</span>
            <select
              value={applicationId}
              onChange={(e) => setApplicationId(e.target.value)}
              className="border border-app-border rounded-lg px-2 py-1 text-xs max-w-56"
            >
              <option value="">Select application…</option>
              {applications.map((a) => <option key={a.id} value={a.id}>{a.company} — {a.role}</option>)}
            </select>
            {applicationId && (
              <span
                className={`text-xs px-2 py-0.5 rounded-full border ${
                  jobReady
                    ? 'bg-emerald-400/10 border-emerald-300 text-emerald-300'
                    : 'bg-app-bg border-app-border text-app-muted'
                }`}
              >
                {jobReady ? '● Job Context: Ready' : 'Job Context: None'}
              </span>
            )}
          </div>
        </div>
        {topbarActions}
      </div>

      {loading || !resume ? (
        <div className="p-8 text-sm text-app-muted">Loading resume…</div>
      ) : (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-[320px_minmax(0,680px)_minmax(420px,1fr)] min-h-0">
          {/* Left: sections + application fit */}
          <aside className="border-r border-app-border bg-app-panel p-4 overflow-y-auto">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-app-faint mb-2">Sections</p>
            <div className="space-y-1">
              {SECTIONS.map((s) => (
                <div
                  key={s.key}
                  className={`flex items-center justify-between rounded-lg px-2 py-1.5 ${
                    activeSection === s.key ? 'bg-app-accent-soft border border-emerald-200' : 'hover:bg-app-bg'
                  }`}
                >
                  <Button
                    variant="ghost"
                    onClick={() => setActiveSection(s.key)}
                    className="h-auto w-auto justify-start text-sm text-left flex-1 truncate"
                  >
                    {s.label}
                  </Button>
                  <TailorButton />
                </div>
              ))}
            </div>

            <p className="text-[11px] font-semibold uppercase tracking-wide text-app-faint mt-5 mb-2">Application Fit</p>
            {!applicationId ? (
              <p className="text-xs text-app-muted">Select a target application to see the fit.</p>
            ) : !jobReady ? (
              <p className="text-xs text-app-muted">Analyze the job description in this application's Job Context tab first.</p>
            ) : fitError ? (
              <p className="text-xs text-red-600">{fitError}</p>
            ) : (
              <JobMatchAnalysis analysis={analysis} loading={fitLoading} />
            )}
          </aside>

          {/* Center: selected section content with (deferred) tailor buttons */}
          <main className="overflow-y-auto p-6">
            <SectionEditorView section={activeSection} resumeJson={resume.resumeJson} />
          </main>

          {/* Right: live preview */}
          <aside className="border-l border-app-border bg-app-bg overflow-y-auto">
            <div className="p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-app-faint mb-2">Live Preview</p>
              <div className="bg-app-panel border border-app-border rounded-lg shadow-sm overflow-hidden">
                <ResumePreview resumeJson={resume.resumeJson} />
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  )
}

const SECTION_LABEL: Record<SectionKey, string> = {
  summary: 'Summary',
  education: 'Education',
  personalProjects: 'Personal Projects',
  professionalExperience: 'Professional Experience',
  skillsInterests: 'Skills & Interests',
}

function ItemCard({
  title,
  subtitle,
  included,
  bullets,
}: {
  title: string
  subtitle?: string
  included?: boolean
  bullets: { id: string; text: string }[]
}) {
  return (
    <div className="border border-app-border rounded-xl p-4 mb-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-sm">{title || 'Untitled'}</p>
          {subtitle && <p className="text-xs text-app-muted">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {included !== undefined && (
            <span className={`text-[11px] ${included ? 'text-app-accent' : 'text-app-faint'}`}>
              {included ? '✓ Included' : 'Excluded'}
            </span>
          )}
          <TailorButton />
        </div>
      </div>
      {bullets.length > 0 && (
        <ul className="mt-2 space-y-1 list-disc pl-5 text-sm text-app-body">
          {bullets.map((b) => (b.text.trim() ? <li key={b.id}>{b.text}</li> : null))}
        </ul>
      )}
    </div>
  )
}

// Read-only display of one section's content (editing happens on the resume
// detail page). Each item carries a deferred Tailor button.
function SectionEditorView({ section, resumeJson }: { section: SectionKey; resumeJson: ResumeJson }) {
  return (
    <div className="max-w-3xl">
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-lg font-bold">{SECTION_LABEL[section]}</h2>
        <TailorButton variant="primary" label="Tailor with AI" />
      </div>
      <p className="text-xs text-app-muted mb-4">
        Editing happens in the resume page; AI tailoring is coming in a later phase.
      </p>

      {section === 'summary' && (
        <div className="border border-app-border rounded-xl p-4">
          <p className="text-sm text-app-body whitespace-pre-wrap">{resumeJson.summary.text || 'No summary yet.'}</p>
        </div>
      )}

      {section === 'education' &&
        (resumeJson.education.length === 0 ? (
          <p className="text-sm text-app-muted">No education entries.</p>
        ) : (
          resumeJson.education.map((e) => (
            <ItemCard
              key={e.id}
              title={e.institution}
              subtitle={[e.qualification, e.grade].filter(Boolean).join(' | ')}
              bullets={e.bullets}
            />
          ))
        ))}

      {section === 'personalProjects' &&
        (resumeJson.personalProjects.length === 0 ? (
          <p className="text-sm text-app-muted">No projects.</p>
        ) : (
          resumeJson.personalProjects.map((p) => (
            <ItemCard
              key={p.id}
              title={p.name}
              subtitle={p.technologies.join(', ')}
              included={p.isIncluded}
              bullets={p.bullets}
            />
          ))
        ))}

      {section === 'professionalExperience' &&
        (resumeJson.professionalExperience.length === 0 ? (
          <p className="text-sm text-app-muted">No experience entries.</p>
        ) : (
          resumeJson.professionalExperience.map((x) => (
            <ItemCard
              key={x.id}
              title={[x.organisation, x.location].filter(Boolean).join(' • ')}
              subtitle={x.role}
              included={x.isIncluded}
              bullets={x.bullets}
            />
          ))
        ))}

      {section === 'skillsInterests' && (
        <div className="border border-app-border rounded-xl p-4 text-sm text-app-body space-y-1">
          <p><span className="font-semibold">Technical:</span> {resumeJson.skillsInterests.technicalSkills.join(', ') || '—'}</p>
          <p><span className="font-semibold">Tools:</span> {resumeJson.skillsInterests.tools.join(', ') || '—'}</p>
          <p><span className="font-semibold">Interests:</span> {resumeJson.skillsInterests.interests.join(', ') || '—'}</p>
        </div>
      )}
    </div>
  )
}
