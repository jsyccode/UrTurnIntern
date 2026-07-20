interface Props {
  jobDescription: string
  onJobDescriptionChange: (value: string) => void
  sourceUrl?: string
  onSourceUrlChange?: (value: string) => void
  showUrl?: boolean
  rows?: number
  disabled?: boolean
}

const fieldClass = 'w-full border border-app-border rounded-lg px-3 py-2 text-sm outline-none focus:border-app-accent'

export function JobDescriptionFields({
  jobDescription,
  onJobDescriptionChange,
  sourceUrl = '',
  onSourceUrlChange,
  showUrl = true,
  rows = 8,
  disabled = false,
}: Props) {
  return (
    <div className="space-y-3">
      {showUrl && (
        <div>
          <label className="block text-xs font-medium text-app-muted mb-1">Job URL (optional)</label>
          <input
            type="url"
            placeholder="https://company.com/jobs/…"
            value={sourceUrl}
            onChange={(e) => onSourceUrlChange?.(e.target.value)}
            disabled={disabled}
            className={fieldClass}
          />
        </div>
      )}
      <div>
        <label className="block text-xs font-medium text-app-muted mb-1">Job description</label>
        <textarea
          placeholder="Paste the full job description here…"
          value={jobDescription}
          onChange={(e) => onJobDescriptionChange(e.target.value)}
          rows={rows}
          disabled={disabled}
          className={`${fieldClass} resize-none`}
        />
      </div>
    </div>
  )
}
