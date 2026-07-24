import { useRef } from 'react'
import { ChevronDown, FileText, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useResumes } from '@/features/resumes/hooks/useResumes'
import type { ApplicationResumeSummary } from '@/features/applications/types'

interface Props {
  accessToken: string
  resume: ApplicationResumeSummary | null | undefined
  uploading?: boolean
  onUploadResume: (file: File) => void
  onChooseLibraryResume: (resumeId: string) => void
  onRemoveResume: () => void
}

// Lets the user designate which resume was submitted for an application,
// either by uploading a file (tagged kind="resume" in the documents table)
// or by pointing at a live entry in the resume library. Mounted once per
// open application-details modal, alongside ApplicationDocumentsSection.
export function ResumeSection({
  accessToken,
  resume,
  uploading,
  onUploadResume,
  onChooseLibraryResume,
  onRemoveResume,
}: Props) {
  const { resumes } = useResumes(accessToken)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const label = resume ? (resume.source === 'library' ? resume.title : resume.fileName) : null

  return (
    <div>
      <p className="text-xs font-medium text-app-muted mb-1">Resume</p>
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) onUploadResume(file)
          event.target.value = ''
        }}
      />
      <div className="flex items-center gap-2 rounded-lg border border-app-border bg-app-bg px-3 py-2">
        <FileText size={14} className="shrink-0 text-app-muted" aria-hidden="true" />
        {label ? (
          <span className="min-w-0 flex-1 truncate text-sm text-app-ink" title={label}>
            {label}
          </span>
        ) : (
          <span className="flex-1 text-sm text-app-faint">No resume attached</span>
        )}
        {resume && (
          <Button
            type="button"
            variant="ghost"
            onClick={onRemoveResume}
            className="h-auto w-auto shrink-0 p-1 text-app-faint hover:text-red-600"
            aria-label="Remove resume"
          >
            <X size={13} />
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                disabled={uploading}
                className="h-auto w-auto shrink-0 gap-1 px-2 py-1 text-xs font-medium text-app-accent"
              />
            }
          >
            {uploading ? 'Uploading…' : resume ? 'Change' : 'Attach'}
            <ChevronDown size={12} aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="w-56 rounded-xl border border-app-border bg-app-panel p-1.5 shadow-xl"
          >
            <DropdownMenuItem
              onClick={() => fileInputRef.current?.click()}
              className="px-2.5 py-2 text-xs"
            >
              Upload a file
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-app-faint">
              From your library
            </DropdownMenuLabel>
            {resumes.length === 0 && (
              <p className="px-2.5 py-2 text-xs text-app-faint">No resumes saved yet.</p>
            )}
            {resumes.map((r) => (
              <DropdownMenuItem
                key={r.id}
                onClick={() => onChooseLibraryResume(r.id)}
                className="px-2.5 py-2 text-xs"
              >
                <span className="min-w-0 flex-1 truncate">{r.title}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )
}
