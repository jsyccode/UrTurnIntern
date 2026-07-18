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
    <div className="bg-card border border-input rounded-xl p-4 shadow-sm transition hover:shadow-md hover:border-primary">
      <button type="button" onClick={onOpen} className="block w-full text-left">
        <h3 className="font-semibold text-base mb-1 text-foreground hover:text-primary">{resume.title}</h3>
        <p className="text-sm text-muted-foreground mb-4">
          {resume.resumeJson.contact.fullName || 'No name set'}
        </p>
      </button>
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
