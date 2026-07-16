import { useState } from 'react'
import { useResumes } from '@/features/resumes/hooks/useResumes'
import { parseResume } from '@/features/resumes/hooks/useResume'
import { ResumeCard } from '@/features/resumes/components/ResumeCard'
import { CreateResumeModal } from '@/features/resumes/components/CreateResumeModal'
import { Button } from '@/components/ui/button'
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
    <div className="min-h-screen bg-gradient-to-b from-blue-50/50 via-gray-50 to-gray-50">
      <div className="bg-white border-b border-gray-100 px-5 h-12 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            title="Back to applications"
            aria-label="Back to applications"
            className="shrink-0 -ml-1 flex items-center justify-center w-8 h-8 rounded-lg text-gray-600 hover:bg-gray-100"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="19" y1="12" x2="5" y2="12" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
          </button>
          <span className="text-sm font-semibold">Resumes</span>
        </div>
        <button onClick={onOpenAIBuilder} className="text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50">
          Resume fit Analysis
        </button>
      </div>

      {/* Background resume-parse indicator (non-blocking). */}
      {parsingResumeIds.length > 0 && (
        <div className="px-5 py-2 text-xs text-blue-600 flex items-center gap-2">
          <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" />
          {parsingResumeIds.length === 1
            ? 'Parsing resume in the background — it will update once ready.'
            : `Parsing ${parsingResumeIds.length} resumes in the background — they will update once ready.`}
        </div>
      )}

      <div className="p-8">
        <div className="flex flex-wrap items-center gap-4 mb-6">
          <h1 className="text-2xl font-bold shrink-0 text-blue-800">Resume library</h1>
          <div className="flex-1 flex justify-center min-w-[200px]">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="🔍 Search resumes..."
              className="w-full max-w-sm rounded-md border border-gray-300 bg-white/90 px-2 py-1 text-xs text-gray-700 shadow-sm outline-none transition focus:border-blue-400 focus:ring-1 focus:ring-blue-200"
            />
          </div>
          {/* Only show this once resumes exist — the empty state below has its own "Create resume" CTA. */}
          {resumes.length > 0 && <Button onClick={() => setShowCreate(true)}>New resume</Button>}
        </div>

        {error && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm">{error}</div>}
        {loading && <div className="text-sm text-gray-500">Loading resumes…</div>}

        {!loading && resumes.length === 0 ? (
          <div className="text-center py-12 bg-white border border-gray-300 rounded-xl shadow-sm">
            <p className="text-gray-600 mb-4">No resumes yet. Create one to get started.</p>
            <Button onClick={() => setShowCreate(true)}>Create resume</Button>
          </div>
        ) : !loading && filtered.length === 0 ? (
          <div className="text-center py-12 bg-white border border-gray-300 rounded-xl shadow-sm">
            <p className="text-gray-600">No resumes match “{query}”.</p>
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
