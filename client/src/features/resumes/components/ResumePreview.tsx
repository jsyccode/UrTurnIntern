import type {
  EducationEntry,
  ExperienceEntry,
  ProjectEntry,
  ResumeBullet,
  ResumeJson,
} from '@/features/resumes/types'

// Pure presentational renderer: turns a ResumeJson into a formatted resume
// document. Shared by the resume detail page and the AI Builder Live Preview.

/** Section keys, kept in sync with the builder's ResumeSectionKey, used to anchor scroll-sync. */
export type PreviewSectionKey =
  | 'summary'
  | 'education'
  | 'personalProjects'
  | 'professionalExperience'
  | 'skillsInterests'

interface Props {
  resumeJson: ResumeJson
  className?: string
  /** Optional: register each rendered section's DOM node so a parent can scroll-sync to it. */
  registerSectionRef?: (key: PreviewSectionKey, el: HTMLDivElement | null) => void
}

function dateRange(start?: string, end?: string): string {
  if (start && end) return `${start} – ${end}`
  return start || end || ''
}

function Bullets({ bullets }: { bullets: ResumeBullet[] }) {
  if (bullets.length === 0) return null
  return (
    <ul className="mt-1 space-y-0.5 list-disc pl-5 text-[13px] text-foreground">
      {bullets.map((b) => (b.text.trim() ? <li key={b.id}>{b.text}</li> : null))}
    </ul>
  )
}

function SectionHeading({ children }: { children: string }) {
  return (
    <h3 className="mt-4 mb-1 text-[11px] font-bold uppercase tracking-wide text-foreground border-b border-input pb-0.5">
      {children}
    </h3>
  )
}

export function ResumePreview({ resumeJson, className, registerSectionRef }: Props) {
  const sectionRef = (key: PreviewSectionKey) => (el: HTMLDivElement | null) => registerSectionRef?.(key, el)
  const { contact, summary, education, personalProjects, professionalExperience, skillsInterests } =
    resumeJson

  const contactLine = [contact.phone, contact.email, contact.linkedin, contact.github, contact.portfolio]
    .filter((x): x is string => Boolean(x && x.trim()))
    .join(' • ')

  const includedProjects = personalProjects.filter((p) => p.isIncluded)
  const includedExperience = professionalExperience.filter((x) => x.isIncluded)

  const hasSkills =
    skillsInterests.technicalSkills.length > 0 ||
    skillsInterests.tools.length > 0 ||
    skillsInterests.interests.length > 0

  return (
    <div className={`bg-card text-foreground px-8 py-7 ${className ?? ''}`}>
      {/* Header */}
      <div className="text-center">
        <h1 className="text-xl font-bold tracking-wide uppercase">
          {contact.fullName || 'Your Name'}
        </h1>
        {contactLine && <p className="mt-1 text-[12px] text-muted-foreground">{contactLine}</p>}
      </div>

      {summary.text.trim() && (
        <div ref={sectionRef('summary')} className="scroll-mt-2">
          <SectionHeading>Summary</SectionHeading>
          <p className="text-[13px] text-foreground whitespace-pre-wrap">{summary.text}</p>
        </div>
      )}

      {education.length > 0 && (
        <div ref={sectionRef('education')} className="scroll-mt-2">
          <SectionHeading>Education</SectionHeading>
          {education.map((e: EducationEntry) => (
            <div key={e.id} className="mb-2">
              <div className="flex justify-between gap-3">
                <span className="font-semibold text-[13px]">{e.institution}</span>
                <span className="text-[12px] text-muted-foreground shrink-0">{dateRange(e.startDate, e.endDate)}</span>
              </div>
              <p className="text-[12px] text-muted-foreground italic">
                {[e.qualification, e.grade].filter(Boolean).join(' | ')}
              </p>
              <Bullets bullets={e.bullets} />
            </div>
          ))}
        </div>
      )}

      {includedProjects.length > 0 && (
        <div ref={sectionRef('personalProjects')} className="scroll-mt-2">
          <SectionHeading>Personal Projects</SectionHeading>
          {includedProjects.map((p: ProjectEntry) => (
            <div key={p.id} className="mb-2">
              <div className="flex justify-between gap-3">
                <span className="font-semibold text-[13px]">
                  {p.name}
                  {p.technologies.length > 0 && (
                    <span className="font-normal text-muted-foreground italic">
                      {' '}({p.technologies.join(', ')})
                    </span>
                  )}
                </span>
                <span className="text-[12px] text-muted-foreground shrink-0">{dateRange(p.startDate, p.endDate)}</span>
              </div>
              <Bullets bullets={p.bullets} />
            </div>
          ))}
        </div>
      )}

      {includedExperience.length > 0 && (
        <div ref={sectionRef('professionalExperience')} className="scroll-mt-2">
          <SectionHeading>Professional Experience</SectionHeading>
          {includedExperience.map((x: ExperienceEntry) => (
            <div key={x.id} className="mb-2">
              <div className="flex justify-between gap-3">
                <span className="font-semibold text-[13px]">
                  {[x.organisation, x.location].filter(Boolean).join(' • ')}
                </span>
                <span className="text-[12px] text-muted-foreground shrink-0">{dateRange(x.startDate, x.endDate)}</span>
              </div>
              {x.role && <p className="text-[12px] text-muted-foreground italic">{x.role}</p>}
              <Bullets bullets={x.bullets} />
            </div>
          ))}
        </div>
      )}

      {hasSkills && (
        <div ref={sectionRef('skillsInterests')} className="scroll-mt-2">
          <SectionHeading>Skills &amp; Interests</SectionHeading>
          <div className="text-[13px] text-foreground space-y-0.5">
            {skillsInterests.technicalSkills.length > 0 && (
              <p><span className="font-semibold">Technical:</span> {skillsInterests.technicalSkills.join(', ')}</p>
            )}
            {skillsInterests.tools.length > 0 && (
              <p><span className="font-semibold">Tools:</span> {skillsInterests.tools.join(', ')}</p>
            )}
            {skillsInterests.interests.length > 0 && (
              <p><span className="font-semibold">Interests:</span> {skillsInterests.interests.join(', ')}</p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
