import type {
  EducationEntry,
  ExperienceEntry,
  ProjectEntry,
  ResumeBullet,
  ResumeJson,
} from '@/features/resumes/types'
import {
  createEmptyEducationEntry,
  createEmptyExperienceEntry,
  createEmptyProjectEntry,
  createEmptyResumeBullet,
} from '@/features/resumes/types'
import { Button } from '@/components/ui/button'
import { useState } from 'react'

// Controlled structured editor for a ResumeJson. The parent owns the draft state
// and the Save/Cancel actions; this component only emits the next value.
interface Props {
  value: ResumeJson
  onChange: (next: ResumeJson) => void
}

const inputClass =
  'w-full border border-input bg-card rounded-lg px-3 py-2 text-sm shadow-sm outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20'
const labelClass = 'block text-xs font-medium text-muted-foreground mb-1'

function Field({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
}) {
  return (
    <div>
      <label className={labelClass}>{label}</label>
      <input className={inputClass} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}

function CommaList({
  label,
  values,
  onChange,
  placeholder,
}: {
  label: string
  values: string[]
  onChange: (v: string[]) => void
  placeholder?: string
}) {
  // Keep the raw text the user is typing in local state so spaces and trailing
  // commas survive while editing. We only parse into the array (trim + drop
  // empties) for storage. Re-sync from `values` when it changes externally.
  const [text, setText] = useState(values.join(', '))
  const [prevValues, setPrevValues] = useState(values)

  if (values !== prevValues) {
    setPrevValues(values)
    const parsed = text
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (parsed.join(' ') !== values.join(' ')) {
      setText(values.join(', '))
    }
  }

  return (
    <div>
      <label className={labelClass}>{label}</label>
      <input
        className={inputClass}
        value={text}
        placeholder={placeholder ?? 'Comma-separated'}
        onChange={(e) => {
          setText(e.target.value)
          onChange(
            e.target.value
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          )
        }}
      />
    </div>
  )
}

// Editable list of bullet texts (existing tags/technologies/metrics metadata is
// preserved on edit so AI matching keeps working).
function BulletsEditor({
  bullets,
  onChange,
}: {
  bullets: ResumeBullet[]
  onChange: (b: ResumeBullet[]) => void
}) {
  return (
    <div className="mt-2">
      <label className={labelClass}>Bullets</label>
      <div className="space-y-1.5">
        {bullets.map((b) => (
          <div key={b.id} className="flex gap-2">
            <input
              className={inputClass}
              value={b.text}
              placeholder="Describe an achievement…"
              onChange={(e) => onChange(bullets.map((x) => (x.id === b.id ? { ...x, text: e.target.value } : x)))}
            />
            <button
              type="button"
              onClick={() => onChange(bullets.filter((x) => x.id !== b.id))}
              className="text-xs text-muted-foreground/70 hover:text-destructive shrink-0 px-1"
              aria-label="Remove bullet"
            >
              ✕
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => onChange([...bullets, createEmptyResumeBullet('')])}
        className="mt-1.5 text-xs text-primary hover:underline"
      >
        + Add bullet
      </button>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-card border border-input rounded-xl p-4 shadow-sm">
      <h3 className="text-sm font-semibold mb-3">{title}</h3>
      {children}
    </div>
  )
}

function EntryCard({ children, onRemove }: { children: React.ReactNode; onRemove: () => void }) {
  return (
    <div className="border border-input bg-muted/60 rounded-lg p-3 mb-3 relative">
      <button
        type="button"
        onClick={onRemove}
        className="absolute top-2 right-2 text-xs text-muted-foreground/70 hover:text-destructive"
      >
        Remove
      </button>
      {children}
    </div>
  )
}

export function ResumeEditor({ value, onChange }: Props) {
  function patch(p: Partial<ResumeJson>) {
    onChange({ ...value, ...p })
  }

  // --- Education ---
  function updateEducation(id: string, p: Partial<EducationEntry>) {
    patch({ education: value.education.map((e) => (e.id === id ? { ...e, ...p } : e)) })
  }
  // --- Projects ---
  function updateProject(id: string, p: Partial<ProjectEntry>) {
    patch({ personalProjects: value.personalProjects.map((e) => (e.id === id ? { ...e, ...p } : e)) })
  }
  // --- Experience ---
  function updateExperience(id: string, p: Partial<ExperienceEntry>) {
    patch({
      professionalExperience: value.professionalExperience.map((e) => (e.id === id ? { ...e, ...p } : e)),
    })
  }

  return (
    <div className="space-y-4">
      <Section title="Contact">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Full name" value={value.contact.fullName} onChange={(v) => patch({ contact: { ...value.contact, fullName: v } })} placeholder="Jane Doe" />
          <Field label="Phone" value={value.contact.phone ?? ''} onChange={(v) => patch({ contact: { ...value.contact, phone: v || undefined } })} />
          <Field label="Email" value={value.contact.email ?? ''} onChange={(v) => patch({ contact: { ...value.contact, email: v || undefined } })} />
          <Field label="LinkedIn" value={value.contact.linkedin ?? ''} onChange={(v) => patch({ contact: { ...value.contact, linkedin: v || undefined } })} />
          <Field label="GitHub" value={value.contact.github ?? ''} onChange={(v) => patch({ contact: { ...value.contact, github: v || undefined } })} />
          <Field label="Portfolio" value={value.contact.portfolio ?? ''} onChange={(v) => patch({ contact: { ...value.contact, portfolio: v || undefined } })} />
        </div>
      </Section>

      <Section title="Summary">
        <textarea
          className={`${inputClass} resize-none`}
          rows={4}
          value={value.summary.text}
          placeholder="A short professional summary…"
          onChange={(e) => patch({ summary: { text: e.target.value } })}
        />
      </Section>

      <Section title="Education">
        {value.education.map((e) => (
          <EntryCard key={e.id} onRemove={() => patch({ education: value.education.filter((x) => x.id !== e.id) })}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Institution" value={e.institution} onChange={(v) => updateEducation(e.id, { institution: v })} />
              <Field label="Qualification" value={e.qualification} onChange={(v) => updateEducation(e.id, { qualification: v })} />
              <Field label="Start" value={e.startDate ?? ''} onChange={(v) => updateEducation(e.id, { startDate: v || undefined })} placeholder="Aug 2022" />
              <Field label="End" value={e.endDate ?? ''} onChange={(v) => updateEducation(e.id, { endDate: v || undefined })} placeholder="May 2026 / Present" />
              <Field label="Grade" value={e.grade ?? ''} onChange={(v) => updateEducation(e.id, { grade: v || undefined })} placeholder="GPA 3.8/4.0" />
            </div>
            <BulletsEditor bullets={e.bullets} onChange={(b) => updateEducation(e.id, { bullets: b })} />
          </EntryCard>
        ))}
        <Button variant="outline" size="sm" onClick={() => patch({ education: [...value.education, createEmptyEducationEntry()] })}>
          + Add education
        </Button>
      </Section>

      <Section title="Personal Projects">
        {value.personalProjects.map((p) => (
          <EntryCard key={p.id} onRemove={() => patch({ personalProjects: value.personalProjects.filter((x) => x.id !== p.id) })}>
            <div className="flex items-center justify-between mb-2">
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input type="checkbox" checked={p.isIncluded} onChange={(e) => updateProject(p.id, { isIncluded: e.target.checked })} />
                Included in resume
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Name" value={p.name} onChange={(v) => updateProject(p.id, { name: v })} />
              <CommaList label="Technologies" values={p.technologies} onChange={(v) => updateProject(p.id, { technologies: v })} />
              <Field label="Start" value={p.startDate ?? ''} onChange={(v) => updateProject(p.id, { startDate: v || undefined })} />
              <Field label="End" value={p.endDate ?? ''} onChange={(v) => updateProject(p.id, { endDate: v || undefined })} />
            </div>
            <BulletsEditor bullets={p.bullets} onChange={(b) => updateProject(p.id, { bullets: b })} />
          </EntryCard>
        ))}
        <Button variant="outline" size="sm" onClick={() => patch({ personalProjects: [...value.personalProjects, createEmptyProjectEntry()] })}>
          + Add project
        </Button>
      </Section>

      <Section title="Professional Experience">
        {value.professionalExperience.map((x) => (
          <EntryCard key={x.id} onRemove={() => patch({ professionalExperience: value.professionalExperience.filter((e) => e.id !== x.id) })}>
            <div className="flex items-center justify-between mb-2">
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input type="checkbox" checked={x.isIncluded} onChange={(e) => updateExperience(x.id, { isIncluded: e.target.checked })} />
                Included in resume
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Organisation" value={x.organisation} onChange={(v) => updateExperience(x.id, { organisation: v })} />
              <Field label="Role" value={x.role} onChange={(v) => updateExperience(x.id, { role: v })} />
              <Field label="Location" value={x.location ?? ''} onChange={(v) => updateExperience(x.id, { location: v || undefined })} />
              <Field label="Start" value={x.startDate ?? ''} onChange={(v) => updateExperience(x.id, { startDate: v || undefined })} />
              <Field label="End" value={x.endDate ?? ''} onChange={(v) => updateExperience(x.id, { endDate: v || undefined })} />
            </div>
            <BulletsEditor bullets={x.bullets} onChange={(b) => updateExperience(x.id, { bullets: b })} />
          </EntryCard>
        ))}
        <Button variant="outline" size="sm" onClick={() => patch({ professionalExperience: [...value.professionalExperience, createEmptyExperienceEntry()] })}>
          + Add experience
        </Button>
      </Section>

      <Section title="Skills & Interests">
        <div className="space-y-3">
          <CommaList label="Technical skills" values={value.skillsInterests.technicalSkills} onChange={(v) => patch({ skillsInterests: { ...value.skillsInterests, technicalSkills: v } })} />
          <CommaList label="Tools" values={value.skillsInterests.tools} onChange={(v) => patch({ skillsInterests: { ...value.skillsInterests, tools: v } })} />
          <CommaList label="Interests" values={value.skillsInterests.interests} onChange={(v) => patch({ skillsInterests: { ...value.skillsInterests, interests: v } })} />
        </div>
      </Section>
    </div>
  )
}
