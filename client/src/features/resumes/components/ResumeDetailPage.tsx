import { useRef, useState } from 'react'
import type { ResumeJson } from '@/features/resumes/types'
import { useResume, parseResume } from '@/features/resumes/hooks/useResume'
import { ResumePreview } from '@/features/resumes/components/ResumePreview'
import { ResumeEditor } from '@/features/resumes/components/ResumeEditor'
import { Button } from '@/components/ui/button'

interface Props {
  accessToken: string
  resumeId: string
  onBack: () => void
  onOpenInBuilder: () => void
}

export function ResumeDetailPage({ accessToken, resumeId, onBack, onOpenInBuilder }: Props) {
  const { resume, loading, saving, error, save } = useResume(resumeId, accessToken)
  const [mode, setMode] = useState<'view' | 'edit'>('view')
  const [draft, setDraft] = useState<ResumeJson | null>(null)
  const [draftTitle, setDraftTitle] = useState('')
  const [parsing, setParsing] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  function startEditing() {
    if (!resume) return
    setNotice(null)
    setDraft(structuredClone(resume.resumeJson))
    setDraftTitle(resume.title)
    setMode('edit')
  }

  async function handleSave() {
    if (!draft) return
    try {
      await save({ title: draftTitle.trim() || resume?.title, resumeJson: draft })
      setMode('view')
      setDraft(null)
    } catch {
      // error surfaced via the hook's `error`
    }
  }

  async function handleUpload(files: FileList | null) {
    if (!files || files.length === 0) return
    setParsing(true)
    setNotice(null)
    try {
      const parsed = await parseResume([files[0]!], accessToken)
      setDraft(parsed)
      setNotice('Parsed from file — review the fields below, then Save.')
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to parse the file')
    } finally {
      setParsing(false)
    }
  }

  const topbar = (
    <div className="bg-card border-b border-border px-5 h-12 flex items-center justify-between">
      <span className="text-sm font-semibold truncate">{resume?.title ?? 'Resume'}</span>
      <div className="flex items-center gap-3">
        {mode === 'view' && (
          <button onClick={onOpenInBuilder} className="text-xs px-3 py-1.5 border border-border rounded-lg hover:bg-muted">
            Open in Resume fit Analysis
          </button>
        )}
        <button onClick={onBack} className="text-xs px-3 py-1.5 border border-border rounded-lg hover:bg-muted">
          Back to library
        </button>
      </div>
    </div>
  )

  if (loading) {
    return (
      <div className="min-h-screen bg-muted">
        {topbar}
        <div className="p-8 text-sm text-muted-foreground">Loading resume…</div>
      </div>
    )
  }

  if (error && !resume) {
    return (
      <div className="min-h-screen bg-muted">
        {topbar}
        <div className="p-8 text-sm text-destructive">{error}</div>
      </div>
    )
  }

  if (!resume) return null

  return (
    <div className="min-h-screen bg-muted">
      {topbar}

      {mode === 'view' ? (
        <div className="p-6 max-w-3xl mx-auto">
          <div className="flex justify-end mb-3">
            <Button onClick={startEditing}>Edit</Button>
          </div>
          <div className="bg-card border border-input rounded-xl shadow-sm overflow-hidden">
            <ResumePreview resumeJson={resume.resumeJson} />
          </div>
        </div>
      ) : (
        <div className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4 max-w-6xl mx-auto">
            <input
              className="border border-border rounded-lg px-3 py-2 text-sm w-72 outline-none focus:border-input"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder="Resume title"
            />
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,text/plain"
                className="hidden"
                onChange={(e) => {
                  void handleUpload(e.target.files)
                  e.target.value = ''
                }}
              />
              <Button variant="outline" onClick={() => fileInputRef.current?.click()} disabled={parsing}>
                {parsing ? 'Parsing…' : 'Upload PDF'}
              </Button>
              <Button variant="outline" onClick={() => { setMode('view'); setDraft(null); setNotice(null) }} disabled={saving}>
                Cancel
              </Button>
              <Button onClick={handleSave} disabled={saving || !draft}>
                {saving ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </div>

          {notice && <p className="max-w-6xl mx-auto mb-3 text-xs text-muted-foreground bg-primary/10 rounded p-2">{notice}</p>}
          {error && <p className="max-w-6xl mx-auto mb-3 text-xs text-destructive">{error}</p>}

          {draft && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-6xl mx-auto">
              <div>
                <ResumeEditor value={draft} onChange={setDraft} />
              </div>
              <div className="lg:sticky lg:top-6 self-start w-full">
                <p className="text-xs font-medium text-muted-foreground mb-1">Live preview</p>
                <div className="bg-card border border-input rounded-xl shadow-sm overflow-hidden">
                  <ResumePreview resumeJson={draft} />
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
