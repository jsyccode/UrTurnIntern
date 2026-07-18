interface Props {
  jobDescription: string
  onJobDescriptionChange: (value: string) => void
  sourceUrl?: string
  onSourceUrlChange?: (value: string) => void
  // When false, the optional Job URL input is hidden. The Add page hides it
  // because it already has a "Listing URL" field that doubles as the source URL.
  showUrl?: boolean
  rows?: number
  disabled?: boolean
}

// Presentational Job-URL + Job-description inputs, shared by the Add form and the
// Job Context tab so the paste-and-analyze UI stays consistent.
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
          <label className="block text-xs font-medium text-muted-foreground mb-1">Job URL (optional)</label>
          <input
            type="url"
            placeholder="https://company.com/jobs/…"
            value={sourceUrl}
            onChange={(e) => onSourceUrlChange?.(e.target.value)}
            disabled={disabled}
            className="w-full border border-input bg-card text-foreground rounded-lg px-3 py-2 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
          />
        </div>
      )}
      <div>
        <label className="block text-xs font-medium text-muted-foreground mb-1">Job description</label>
        <textarea
          placeholder="Paste the full job description here…"
          value={jobDescription}
          onChange={(e) => onJobDescriptionChange(e.target.value)}
          rows={rows}
          disabled={disabled}
          className="w-full border border-input bg-card text-foreground rounded-lg px-3 py-2 text-sm outline-none focus:border-ring focus:ring-2 focus:ring-ring/20 resize-none"
        />
      </div>
    </div>
  )
}
