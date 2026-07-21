import { useState } from 'react'
import { ArrowLeft, FilePlus2, FileText, Sparkles } from 'lucide-react'
import { useResumes } from '@/features/resumes/hooks/useResumes'
import { parseResume } from '@/features/resumes/hooks/useResume'
import { ResumeCard } from '@/features/resumes/components/ResumeCard'
import { CreateResumeModal } from '@/features/resumes/components/CreateResumeModal'
import { Button } from '@/components/ui/button'
import { ThemeSwitcher } from '@/components/theme/ThemeSwitcher'
import { AppLogo } from '@/components/AppLogo'
import { useToast } from '@/components/toastContext'

interface ResumeLibraryPageProps {
  accessToken: string
  onBack: () => void
  /** Open the AI Builder with no preselected resume (topbar entry point). */
  onOpenAIBuilder: () => void
  /** Tap a resume card → open its detail/editor page. */
  onOpenResume: (id: string) => void
  /** Open the AI Builder for a specific resume. */
  onOpenInBuilder: (id: string) => void
}

export function ResumeLibraryPage({
  accessToken,
  onBack,
  onOpenAIBuilder,
  onOpenResume,
  onOpenInBuilder,
}: ResumeLibraryPageProps) {
  const { resumes, loading, error, createResume, updateResume, deleteResume } = useResumes(accessToken)
  const { showToast } = useToast()
  const [showCreate, setShowCreate] = useState(false)
  const [query, setQuery] = useState('')
  // Resumes whose imported file is being parsed in the background (post-create).
  const [parsingResumeIds, setParsingResumeIds] = useState<string[]>([])

  const q = query.trim().toLowerCase()
  const filtered = q
    ? resumes.filter(
        (r) =>
          r.title.toLowerCase().includes(q) ||
          (r.resumeJson.contact.fullName ?? '').toLowerCase().includes(q)
      )
    : resumes

  return (
    <div className="min-h-screen app-page">
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-app-border bg-app-panel/90 px-5 backdrop-blur-xl">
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
            <span className="block truncate text-sm font-semibold text-app-ink">Resumes</span>
            <span className="hidden text-[10px] text-app-faint sm:block">Your resume library</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <ThemeSwitcher />
          <Button
            type="button"
            variant="ghost"
            onClick={onOpenAIBuilder}
            className="h-auto w-auto inline-flex items-center gap-1.5 rounded-lg border border-app-border px-3 py-1.5 text-xs text-app-body transition-colors hover:bg-app-soft"
          >
            <Sparkles size={14} />
            <span className="hidden sm:inline">AI Resume Builder</span>
            <span className="sm:hidden">AI Builder</span>
          </Button>
        </div>
      </div>

      {/* Background resume-parse indicator (non-blocking). */}
      {parsingResumeIds.length > 0 && (
        <div className="px-5 py-2 text-xs text-app-accent flex items-center gap-2">
          <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-app-accent/25 border-t-app-accent" />
          {parsingResumeIds.length === 1
            ? 'Parsing resume in the background — it will update once ready.'
            : `Parsing ${parsingResumeIds.length} resumes in the background — they will update once ready.`}
        </div>
      )}

      <div className="p-8">
        <div className="flex flex-wrap items-center gap-4 mb-6">
          <h1 className="text-2xl font-bold shrink-0">Resume library</h1>
          <div className="flex-1 flex justify-center min-w-[200px]">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search resumes…"
              className="w-full max-w-sm rounded-lg border border-app-border bg-app-input-bg px-3 py-1.5 text-xs text-app-ink shadow-sm outline-none transition placeholder:text-app-faint focus:border-app-accent focus:ring-1 focus:ring-app-accent/30"
            />
          </div>
          {/* Only show this once resumes exist — the empty state below has its own "Create resume" CTA. */}
          {!loading && resumes.length > 0 && <Button onClick={() => setShowCreate(true)}>New resume</Button>}
        </div>

        {error && <div className="mb-4 p-3 bg-red-400/10 text-app-danger rounded text-sm">{error}</div>}
        {loading && <div className="text-sm text-app-muted">Loading resumes…</div>}

        {!loading && resumes.length === 0 ? (
          <div className="overflow-hidden rounded-3xl border border-app-border bg-app-panel">
            <div className="grid gap-8 px-8 py-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-center lg:px-12 lg:py-14">
              <div>
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-app-accent-soft text-app-accent-strong">
                  <FilePlus2 size={22} aria-hidden="true" />
                </span>
                <h2 className="mt-5 text-2xl font-semibold tracking-tight text-app-ink">
                  Create one strong base resume.
                </h2>
                <p className="mt-3 max-w-xl text-sm leading-6 text-app-muted">
                  Start from a blank resume or import a PDF. Once it is saved, you can keep versions organized here and open them in the builder when you are ready.
                </p>
                <Button className="mt-6" onClick={() => setShowCreate(true)}>
                  Create your first resume
                </Button>
              </div>
              <div className="rounded-2xl border border-app-border bg-app-bg p-5">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-app-soft text-app-accent-strong">
                    <FileText size={18} aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-app-ink">Your resume library keeps</p>
                    <p className="text-xs text-app-muted">the working files behind each application.</p>
                  </div>
                </div>
                <ul className="mt-5 space-y-3 text-sm text-app-body">
                  <li className="rounded-xl border border-app-border bg-app-panel px-4 py-3">A reusable master resume</li>
                  <li className="rounded-xl border border-app-border bg-app-panel px-4 py-3">Role-specific versions and edits</li>
                  <li className="rounded-xl border border-app-border bg-app-panel px-4 py-3">A clear path back to each saved file</li>
                </ul>
              </div>
            </div>
          </div>
        ) : !loading && filtered.length === 0 ? (
          <div className="text-center py-12 bg-app-panel border border-app-border rounded-xl shadow-sm">
            <p className="text-app-muted">No resumes match "{query}".</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((resume) => (
              <ResumeCard
                key={resume.id}
                resume={resume}
                onOpen={() => onOpenResume(resume.id)}
                onDelete={() => void deleteResume(resume.id)}
                onOpenInBuilder={() => onOpenInBuilder(resume.id)}
              />
            ))}
          </div>
        )}
      </div>

      {showCreate && (
        <CreateResumeModal
          onClose={() => setShowCreate(false)}
          onCreate={async (input, file) => {
            const resume = await createResume(input)
            if (!file) return
            // Parse in the background so the modal can close immediately and
            // the user isn't stuck waiting on this page while it runs.
            setParsingResumeIds((prev) => [...prev, resume.id])
            void (async () => {
              try {
                const resumeJson = await parseResume([file], accessToken)
                await updateResume(resume.id, { resumeJson })
                showToast(`“${resume.title}” was parsed and updated.`, 'success')
              } catch (err) {
                showToast(
                  err instanceof Error ? `Failed to parse “${file.name}”: ${err.message}` : `Failed to parse “${file.name}”`,
                  'error'
                )
              } finally {
                setParsingResumeIds((prev) => prev.filter((id) => id !== resume.id))
              }
            })()
          }}
        />
      )}
    </div>
  )
}
