import { useState } from 'react'
import { Button } from '@/components/ui/button'

export type SaveResumeChoice = { mode: 'replace' } | { mode: 'new'; title: string }

interface SaveResumeModalProps {
  /** Title of the résumé currently being edited — shown so "Replace" is unambiguous. */
  currentTitle: string
  onClose: () => void
  onConfirm: (choice: SaveResumeChoice) => Promise<void> | void
}

// Shown when the user clicks "Save to résumé" with unsaved edits — lets them choose whether the
// draft overwrites the résumé they opened, or is kept separate as a new one (e.g. tailoring a copy
// for a specific job without touching a master résumé).
export function SaveResumeModal({ currentTitle, onClose, onConfirm }: SaveResumeModalProps) {
  const [mode, setMode] = useState<'replace' | 'new'>('replace')
  const [title, setTitle] = useState(`${currentTitle} (copy)`)
  const [submitting, setSubmitting] = useState(false)

  async function handleConfirm() {
    if (mode === 'new' && !title.trim()) return
    setSubmitting(true)
    try {
      await onConfirm(mode === 'replace' ? { mode: 'replace' } : { mode: 'new', title: title.trim() })
      onClose()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50 p-4">
      <div className="bg-app-panel rounded-2xl border border-app-border p-6 max-w-md w-full shadow-xl">
        <h2 className="text-lg font-semibold text-app-ink mb-1">Save changes</h2>
        <p className="text-xs text-app-muted mb-4">
          Choose whether these edits replace “{currentTitle}” or become a new résumé.
        </p>

        <div className="space-y-2 mb-4">
          <label
            className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
              mode === 'replace' ? 'border-app-accent-strong bg-app-accent-soft/60' : 'border-app-border hover:bg-app-bg'
            }`}
          >
            <input
              type="radio"
              name="save-mode"
              checked={mode === 'replace'}
              onChange={() => setMode('replace')}
              className="mt-0.5"
            />
            <span>
              <span className="block text-sm font-medium text-app-ink">Replace “{currentTitle}”</span>
              <span className="block text-xs text-app-muted mt-0.5">
                Overwrite the résumé you're currently editing.
              </span>
            </span>
          </label>

          <label
            className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition-colors ${
              mode === 'new' ? 'border-app-accent-strong bg-app-accent-soft/60' : 'border-app-border hover:bg-app-bg'
            }`}
          >
            <input
              type="radio"
              name="save-mode"
              checked={mode === 'new'}
              onChange={() => setMode('new')}
              className="mt-0.5"
            />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-app-ink">Save as a new résumé</span>
              <span className="block text-xs text-app-muted mt-0.5">
                Keep “{currentTitle}” untouched and save these edits under a new name.
              </span>
              {mode === 'new' && (
                <input
                  type="text"
                  autoFocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  placeholder="e.g. Frontend Intern — Acme Corp"
                  className="mt-2 w-full border border-app-border rounded-lg px-3 py-2 text-sm bg-app-panel"
                />
              )}
            </span>
          </label>
        </div>

        <div className="flex gap-2 justify-end">
          <Button variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button onClick={() => void handleConfirm()} disabled={submitting || (mode === 'new' && !title.trim())}>
            {submitting ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </div>
    </div>
  )
}
