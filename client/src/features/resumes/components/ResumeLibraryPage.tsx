import { useState } from 'react'
import { useResumes } from '@/features/resumes/hooks/useResumes'
import { ResumeCard } from '@/features/resumes/components/ResumeCard'
import { CreateResumeModal } from '@/features/resumes/components/CreateResumeModal'
import { Button } from '@/components/ui/button'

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
  const { resumes, loading, error, createResume, deleteResume } = useResumes(accessToken)
  const [showCreate, setShowCreate] = useState(false)

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-100 px-5 h-12 flex items-center justify-between">
        <span className="text-sm font-semibold">Resumes</span>
        <div className="flex items-center gap-3">
          <button onClick={onOpenAIBuilder} className="text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50">
            AI Resume Builder
          </button>
          <button onClick={onBack} className="text-xs px-3 py-1.5 border border-gray-200 rounded-lg hover:bg-gray-50">
            Back to Applications
          </button>
        </div>
      </div>

      <div className="p-8">
        <div className="flex justify-between items-center mb-6">
          <h1 className="text-2xl font-bold">Resume library</h1>
          <Button onClick={() => setShowCreate(true)}>New resume</Button>
        </div>

        {error && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm">{error}</div>}
        {loading && <div className="text-sm text-gray-500">Loading resumes…</div>}

        {!loading && resumes.length === 0 ? (
          <div className="text-center py-12 bg-white border border-gray-100 rounded-lg">
            <p className="text-gray-600 mb-4">No resumes yet. Create one to get started.</p>
            <Button onClick={() => setShowCreate(true)}>Create resume</Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {resumes.map((resume) => (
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
          accessToken={accessToken}
          onClose={() => setShowCreate(false)}
          onCreate={async (input) => {
            await createResume(input)
          }}
        />
      )}
    </div>
  )
}
