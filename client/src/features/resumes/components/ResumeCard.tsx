import type { ResumeDto } from '@/features/resumes/types'
import { Button } from '@/components/ui/button'

interface ResumeCardProps {
  resume: ResumeDto
  onDelete: () => void
  /** Open the resume's detail/editor page (tapping the card body). */
  onOpen?: () => void
  onOpenInBuilder?: () => void
}

export function ResumeCard({ resume, onDelete, onOpen, onOpenInBuilder }: ResumeCardProps) {
  return (
    <div className="border border-app-border rounded-lg p-4 hover:shadow-md transition">
      <Button variant="ghost" onClick={onOpen} className="h-auto w-full block whitespace-normal text-left">
        <h3 className="font-semibold text-base mb-1 break-words hover:text-app-accent">{resume.title}</h3>
        <p className="text-sm text-app-muted mb-4 break-words">
          {resume.resumeJson.contact.fullName || 'No name set'}
        </p>
      </Button>
      <div className="flex flex-wrap gap-2">
        {onOpen && (
          <Button variant="outline" size="sm" onClick={onOpen}>
            Open
          </Button>
        )}
        {onOpenInBuilder && (
          <Button variant="outline" size="sm" onClick={onOpenInBuilder}>
            Open in Resume fit Analysis
          </Button>
        )}
        <Button variant="destructive" size="sm" onClick={onDelete}>
          Delete
        </Button>
      </div>
    </div>
  )
}
