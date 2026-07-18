import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  createEmptyResumeBullet,
  type ResumeBullet,
  type ResumeJson,
} from '@/features/resumes/types'
import type {
  ReqItem,
  ResumeSectionKey,
  ScoringViewModel,
} from '@/features/resumeBuilder/scoringViewModel'
import { SECTION_ORDER, SECTION_LABELS } from '@/features/resumeBuilder/scoringViewModel'

interface Props {
  resumeJson: ResumeJson
  /** Null until scoring completes — the panel is still fully editable without it. */
  vm: ScoringViewModel | null
  flaggedSection?: ResumeSectionKey
  selectedReqKey?: string
  registerSectionRef: (key: ResumeSectionKey, el: HTMLElement | null) => void
  /** Persist a live edit to the résumé (the page debounces the save). */
  onResumeChange: (next: ResumeJson) => void
  /** Highlight (and scroll to) the résumé section a partial match came from. */
  onFlagSection: (section: ResumeSectionKey, reqKey: string) => void
  /** Open the tailor drawer's AI chat scoped to this section. */
  onTailorSection: (section: ResumeSectionKey) => void
  /** The section currently being tailored in the drawer — drives each button's active state. */
  activeChatSection?: ResumeSectionKey | null
}

const STATE_PILL: Record<ReqItem['state'], string> = {
  met: 'bg-status-offer-soft text-status-offer border-status-offer-badge',
  weak: 'bg-status-oa-soft text-status-oa border-status-oa-badge',
  missing: 'bg-destructive/10 text-destructive border-destructive/30',
}
const STATE_LABEL: Record<ReqItem['state'], string> = { met: 'Met', weak: 'Partial', missing: 'Preferred' }

// A missing must-have (required requirement the résumé doesn't meet) is the most critical gap, so it
// carries a distinct, stronger sign — a solid red "Critical" pill — matching the score panel and
// setting it apart from the lighter "Preferred" badge used for nice-to-have (technical) gaps.
function gapPill(item: Pick<ReqItem, 'state' | 'origin'>): { className: string; label: string } {
  if (item.state === 'missing' && item.origin === 'required') {
    return { className: 'bg-destructive text-destructive-foreground border-destructive', label: 'Critical' }
  }
  return { className: STATE_PILL[item.state], label: STATE_LABEL[item.state] }
}

export function ResumeSectionsPanel({
  resumeJson,
  vm,
  flaggedSection,
  selectedReqKey,
  registerSectionRef,
  onResumeChange,
  onFlagSection,
  onTailorSection,
  activeChatSection,
}: Props) {
  const gapsBySection = new Map((vm?.tailoringBySection ?? []).map((g) => [g.section, g.items]))

  // The requirement the user tapped (from either panel) — used to highlight its résumé evidence.
  const selectedItem = useMemo(() => {
    if (!vm) return undefined
    const all = [...vm.weakMatches, ...vm.missingMustHaves, ...vm.missingNiceToHaves, ...vm.strongMatches]
    return all.find((i) => i.reqKey === selectedReqKey)
  }, [vm, selectedReqKey])

  return (
    <div className="p-4 space-y-5">
      <div>
        <h2 className="text-sm font-bold text-foreground">Your résumé</h2>
        <p className="text-xs text-muted-foreground">Click any line to edit it — changes save automatically.</p>
      </div>

      {SECTION_ORDER.map((key) => {
        const gaps = gapsBySection.get(key) ?? []
        const highlight = selectedItem?.section === key ? selectedItem.evidence : undefined
        const isTailoring = activeChatSection === key
        // The centre pane is the main workspace: every section is a white card lifted off the page
        // with a subtle shadow. Neutral by default; teal border + stronger lift only when the section
        // is being tailored or was flagged from another pane, so "which section am I editing" is clear.
        const isActive = flaggedSection === key || isTailoring
        return (
          <section
            key={key}
            ref={(el) => registerSectionRef(key, el)}
            className={`scroll-mt-4 rounded-xl border bg-card transition-all ${
              isActive ? 'border-primary ring-1 ring-primary/30 shadow-lg' : 'border-input shadow-md'
            }`}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-2.5 border-b border-border bg-card/95 backdrop-blur rounded-t-xl">
              <div className="flex items-center gap-2">
                <h3 className="text-[12px] font-bold uppercase tracking-wide text-muted-foreground">{SECTION_LABELS[key]}</h3>
                {gaps.length > 0 && (
                  <span className="text-[11px] text-status-oa font-medium">{gaps.length} to tailor</span>
                )}
              </div>
              <button
                type="button"
                onClick={() => onTailorSection(key)}
                className={`text-[11px] px-3 py-1.5 rounded-lg ${
                  isTailoring
                    ? 'bg-primary/15 text-primary border border-primary/50'
                    : 'bg-primary text-primary-foreground hover:bg-primary/90'
                }`}
              >
                {isTailoring ? '✨ Tailoring…' : '✨ Tailor with AI'}
              </button>
            </div>

            <div className="px-5 py-4">
              <SectionEditor
                sectionKey={key}
                resumeJson={resumeJson}
                onResumeChange={onResumeChange}
                highlight={highlight}
              />

              {gaps.length > 0 && (
                <div className="mt-3 border-t border-border pt-3 space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground/70">
                    JD gaps that belong here — tap to highlight the line
                  </p>
                  {gaps.map((item) => (
                    <GapCard
                      key={item.reqKey}
                      item={item}
                      highlighted={item.reqKey === selectedReqKey}
                      onSelect={() => onFlagSection(item.section, item.reqKey)}
                    />
                  ))}
                </div>
              )}
            </div>
          </section>
        )
      })}
    </div>
  )
}

function GapCard({ item, highlighted, onSelect }: { item: ReqItem; highlighted?: boolean; onSelect: () => void }) {
  // Every missing gap is red, but graded by intensity: a Critical (missing must-have) gets a deeper
  // red fill + stronger left-accent, while a Preferred (missing nice-to-have) gets a lighter red — the
  // deal-breaker stands out without either reading as an amber "partial". Only weak matches get amber.
  const isCritical = item.state === 'missing' && item.origin === 'required'
  const isMissing = item.state === 'missing'
  const restTone = isCritical
    ? 'border-destructive/40 border-l-4 border-l-red-600 bg-destructive/15 hover:bg-destructive/15'
    : isMissing
      ? 'border-destructive/30 border-l-4 border-l-red-400 bg-destructive/10 hover:bg-destructive/10'
      : 'border-status-oa-badge border-l-4 border-l-amber-400 bg-status-oa-soft/70 hover:bg-status-oa-soft'
  const pill = gapPill(item)
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`w-full text-left rounded-lg border p-2.5 transition-colors ${
        highlighted ? 'border-primary ring-1 ring-primary/30 bg-primary/[0.06]' : restTone
      }`}
    >
      <div className="flex items-center gap-2">
        <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${pill.className}`}>
          {pill.label}
        </span>
        <span className="text-sm font-medium text-foreground">{item.label}</span>
      </div>
      {item.reason && <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{item.reason}</p>}
      {item.state === 'weak' && item.evidence && (
        <p className="mt-1 text-[11px] text-status-offer">
          From your résumé: “<span className="italic">{item.evidence}</span>”{highlighted ? ' — highlighted above.' : ''}
        </p>
      )}
    </button>
  )
}

// ── Substring highlight ──────────────────────────────────────────────────────
// Normalise to lowercase alphanumeric "words" separated by single spaces — the SAME projection the
// server's grounding backstop uses (stripToWords in llmMatchService). Matching parity matters: a
// verdict is kept "Met"/"Partial" only because its evidence survived that lenient check, so the
// highlight must be at least as lenient or it silently fails to mark the line (punctuation/spacing/
// case drift between the model's quoted snippet and the résumé text) — leaving the user to hunt.
// Returns the normalised string plus a map from each normalised-char index to its original index.
function normaliseWithMap(text: string): { norm: string; map: number[] } {
  let norm = ''
  const map: number[] = []
  let prevSpace = true // suppress a leading separator space
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (/[a-z0-9]/i.test(c)) {
      norm += c.toLowerCase()
      map.push(i)
      prevSpace = false
    } else if (!prevSpace) {
      norm += ' '
      map.push(i) // a run of punctuation/space collapses to one separator at its first char
      prevSpace = true
    }
  }
  if (norm.endsWith(' ')) {
    norm = norm.slice(0, -1)
    map.pop()
  }
  return { norm, map }
}

/** Render text, wrapping the first match of `query` (alphanumeric-word-insensitive) in a <mark>. */
function Highlight({ text, query }: { text: string; query?: string }) {
  if (!query) return <>{text}</>
  const needleN = normaliseWithMap(query).norm
  if (!needleN || needleN.length < 4) return <>{text}</>

  const { norm: hayN, map } = normaliseWithMap(text)
  const idxN = hayN.indexOf(needleN)
  if (idxN === -1) return <>{text}</>

  // The needle is trimmed, so its first/last normalised chars are alphanumeric → these map to real
  // characters in the original text (never a collapsed separator).
  const start = map[idxN]
  const endRef = map[idxN + needleN.length - 1]
  if (start === undefined || endRef === undefined) return <>{text}</>
  const end = endRef + 1
  return (
    <>
      {text.slice(0, start)}
      <mark className="bg-status-oa-badge/80 rounded px-0.5">{text.slice(start, end)}</mark>
      {text.slice(end)}
    </>
  )
}

// ── Inline, click-to-edit text ───────────────────────────────────────────────
// Renders as plain résumé text (so the page reads like a real document and the matched
// substring can be <mark>-highlighted). Clicking swaps in a borderless, auto-sizing field
// that inherits the surrounding type, so editing feels in-place rather than form-like.
function InlineText({
  value,
  onChange,
  query,
  placeholder,
  singleLine,
  className,
}: {
  value: string
  onChange: (v: string) => void
  query?: string
  placeholder?: string
  singleLine?: boolean
  className?: string
}) {
  const [editing, setEditing] = useState(false)
  const taRef = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = taRef.current
    if (editing && el && !singleLine) {
      el.style.height = 'auto'
      el.style.height = `${el.scrollHeight}px`
    }
  }, [editing, value, singleLine])

  if (editing) {
    const shared = `w-full bg-muted rounded-sm outline-none ring-1 ring-border px-1 -mx-1 ${className ?? ''}`
    if (singleLine) {
      return (
        <input
          autoFocus
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => setEditing(false)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
          className={shared}
        />
      )
    }
    return (
      <textarea
        ref={taRef}
        autoFocus
        rows={1}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => setEditing(false)}
        className={`${shared} block resize-none whitespace-pre-wrap`}
      />
    )
  }

  const Tag = singleLine ? 'span' : 'div'
  return (
    <Tag
      tabIndex={0}
      role="textbox"
      onClick={() => setEditing(true)}
      onFocus={() => setEditing(true)}
      className={`cursor-text rounded-sm hover:bg-muted/70 focus:bg-muted/70 outline-none ${
        singleLine ? '' : 'whitespace-pre-wrap'
      } ${className ?? ''}`}
    >
      {value ? <Highlight text={value} query={query} /> : <span className="text-muted-foreground/50 italic">{placeholder}</span>}
    </Tag>
  )
}

/** Inline comma-separated list editor (keeps a stable cursor while typing). */
function InlineCommaList({
  value,
  onChange,
  query,
  placeholder,
  className,
}: {
  value: string[]
  onChange: (v: string[]) => void
  query?: string
  placeholder?: string
  className?: string
}) {
  const [editing, setEditing] = useState(false)
  const taRef = useRef<HTMLTextAreaElement>(null)
  // Grow the field to fit its content so a long, comma-separated list wraps across as many lines as
  // it needs — matching how it reads when displayed — instead of collapsing onto one scrolling line.
  const autoSize = () => {
    const el = taRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }
  useLayoutEffect(() => {
    if (editing) autoSize()
  }, [editing])

  if (editing) {
    // Uncontrolled while editing so the caret never jumps when the parsed array re-joins
    // (parent still gets the parsed list live for the preview). A wrapping textarea (not an input)
    // keeps the whole list visible while editing.
    return (
      <textarea
        ref={taRef}
        autoFocus
        rows={1}
        defaultValue={value.join(', ')}
        placeholder={placeholder}
        onChange={(e) => {
          autoSize()
          onChange(e.target.value.split(',').map((s) => s.trim()).filter(Boolean))
        }}
        onBlur={() => setEditing(false)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        className={`block w-full resize-none whitespace-pre-wrap bg-muted rounded-sm outline-none ring-1 ring-border px-1 -mx-1 ${className ?? ''}`}
      />
    )
  }
  return (
    <span
      tabIndex={0}
      role="textbox"
      onClick={() => setEditing(true)}
      onFocus={() => setEditing(true)}
      className={`cursor-text rounded-sm hover:bg-muted/70 focus:bg-muted/70 outline-none ${className ?? ''}`}
    >
      {value.length ? (
        <Highlight text={value.join(', ')} query={query} />
      ) : (
        <span className="text-muted-foreground/50 italic">{placeholder}</span>
      )}
    </span>
  )
}

/** Document-style bulleted list, each bullet inline-editable. */
function BulletList({
  bullets,
  onChange,
  query,
}: {
  bullets: ResumeBullet[]
  onChange: (next: ResumeBullet[]) => void
  query?: string
}) {
  const setText = (id: string, text: string) => onChange(bullets.map((b) => (b.id === id ? { ...b, text } : b)))
  const remove = (id: string) => onChange(bullets.filter((b) => b.id !== id))
  const add = () => onChange([...bullets, createEmptyResumeBullet('')])
  return (
    <ul className="mt-1.5 list-disc pl-5 space-y-1.5 text-[13.5px] leading-[1.55] text-foreground marker:text-muted-foreground/70">
      {bullets.map((b) => (
        <li key={b.id} className="group/bullet">
          <span className="flex items-start gap-1">
            <InlineText
              value={b.text}
              onChange={(v) => setText(b.id, v)}
              query={query}
              placeholder="Describe an achievement…"
              className="flex-1"
            />
            <button
              type="button"
              onClick={() => remove(b.id)}
              title="Remove bullet"
              className="opacity-0 group-hover/bullet:opacity-100 text-muted-foreground/50 hover:text-destructive text-xs shrink-0"
            >
              ✕
            </button>
          </span>
        </li>
      ))}
      <li className="list-none -ml-5">
        <button type="button" onClick={add} className="text-[11px] text-muted-foreground hover:text-foreground">
          + Add bullet
        </button>
      </li>
    </ul>
  )
}

function IncludeToggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-1 text-[10px] text-muted-foreground/70 shrink-0 cursor-pointer">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      Include
    </label>
  )
}

// ── Editable, document-style résumé content per section ──────────────────────
function SectionEditor({
  sectionKey,
  resumeJson,
  onResumeChange,
  highlight,
}: {
  sectionKey: ResumeSectionKey
  resumeJson: ResumeJson
  onResumeChange: (next: ResumeJson) => void
  highlight?: string
}) {
  if (sectionKey === 'summary') {
    return (
      <InlineText
        value={resumeJson.summary.text}
        onChange={(v) => onResumeChange({ ...resumeJson, summary: { ...resumeJson.summary, text: v } })}
        query={highlight}
        placeholder="A short professional summary…"
        className="text-[13px] leading-relaxed text-foreground"
      />
    )
  }

  if (sectionKey === 'education') {
    if (resumeJson.education.length === 0) return <Empty />
    const update = (id: string, patch: Partial<(typeof resumeJson.education)[number]>) =>
      onResumeChange({ ...resumeJson, education: resumeJson.education.map((e) => (e.id === id ? { ...e, ...patch } : e)) })
    return (
      <div className="space-y-5">
        {resumeJson.education.map((e, i) => (
          <div key={e.id} className={i > 0 ? 'pt-4 border-t border-border' : ''}>
            <InlineText value={e.institution} onChange={(v) => update(e.id, { institution: v })} query={highlight} placeholder="Institution" className="text-[13px] font-semibold text-foreground" />
            <p className="text-[12px] text-muted-foreground italic">
              <InlineText value={e.qualification} onChange={(v) => update(e.id, { qualification: v })} query={highlight} placeholder="Qualification" singleLine />
              {' '}
              <InlineText value={e.grade ?? ''} onChange={(v) => update(e.id, { grade: v })} placeholder="Grade" singleLine />
            </p>
            <BulletList bullets={e.bullets} onChange={(bullets) => update(e.id, { bullets })} query={highlight} />
          </div>
        ))}
      </div>
    )
  }

  if (sectionKey === 'personalProjects') {
    if (resumeJson.personalProjects.length === 0) return <Empty />
    const update = (id: string, patch: Partial<(typeof resumeJson.personalProjects)[number]>) =>
      onResumeChange({
        ...resumeJson,
        personalProjects: resumeJson.personalProjects.map((p) => (p.id === id ? { ...p, ...patch } : p)),
      })
    return (
      <div className="space-y-5">
        {resumeJson.personalProjects.map((p, i) => (
          <div key={p.id} className={`${i > 0 ? 'pt-4 border-t border-border' : ''} ${p.isIncluded ? '' : 'opacity-50'}`}>
            <div className="flex items-center justify-between gap-2">
              <InlineText value={p.name} onChange={(v) => update(p.id, { name: v })} query={highlight} placeholder="Project name" className="text-[13px] font-semibold text-foreground flex-1" />
              <IncludeToggle checked={p.isIncluded} onChange={(v) => update(p.id, { isIncluded: v })} />
            </div>
            <p className="text-[12px] text-muted-foreground italic">
              <InlineCommaList value={p.technologies} onChange={(technologies) => update(p.id, { technologies })} query={highlight} placeholder="Technologies" />
            </p>
            <BulletList bullets={p.bullets} onChange={(bullets) => update(p.id, { bullets })} query={highlight} />
          </div>
        ))}
      </div>
    )
  }

  if (sectionKey === 'professionalExperience') {
    if (resumeJson.professionalExperience.length === 0) return <Empty />
    const update = (id: string, patch: Partial<(typeof resumeJson.professionalExperience)[number]>) =>
      onResumeChange({
        ...resumeJson,
        professionalExperience: resumeJson.professionalExperience.map((x) => (x.id === id ? { ...x, ...patch } : x)),
      })
    return (
      <div className="space-y-5">
        {resumeJson.professionalExperience.map((x, i) => (
          <div key={x.id} className={`${i > 0 ? 'pt-4 border-t border-border' : ''} ${x.isIncluded ? '' : 'opacity-50'}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-foreground flex-1">
                <InlineText value={x.organisation} onChange={(v) => update(x.id, { organisation: v })} query={highlight} placeholder="Organisation" singleLine />
                {x.location ? ' • ' : ''}
                <InlineText value={x.location ?? ''} onChange={(v) => update(x.id, { location: v })} placeholder="Location" singleLine className="font-normal text-muted-foreground" />
              </span>
              <IncludeToggle checked={x.isIncluded} onChange={(v) => update(x.id, { isIncluded: v })} />
            </div>
            <p className="text-[12px] text-muted-foreground italic">
              <InlineText value={x.role} onChange={(v) => update(x.id, { role: v })} query={highlight} placeholder="Role" singleLine />
            </p>
            <BulletList bullets={x.bullets} onChange={(bullets) => update(x.id, { bullets })} query={highlight} />
          </div>
        ))}
      </div>
    )
  }

  // skillsInterests
  const s = resumeJson.skillsInterests
  const set = (patch: Partial<typeof s>) => onResumeChange({ ...resumeJson, skillsInterests: { ...s, ...patch } })
  return (
    <div className="text-[13px] text-foreground space-y-1">
      <p>
        <span className="font-semibold">Technical:</span>{' '}
        <InlineCommaList value={s.technicalSkills} onChange={(technicalSkills) => set({ technicalSkills })} query={highlight} placeholder="e.g. Python, React" />
      </p>
      <p>
        <span className="font-semibold">Tools:</span>{' '}
        <InlineCommaList value={s.tools} onChange={(tools) => set({ tools })} query={highlight} placeholder="e.g. Git, Docker" />
      </p>
      <p>
        <span className="font-semibold">Interests:</span>{' '}
        <InlineCommaList value={s.interests} onChange={(interests) => set({ interests })} placeholder="e.g. Open source" />
      </p>
    </div>
  )
}

function Empty() {
  return <p className="text-sm text-muted-foreground/70 italic">This section is empty — add entries in the full editor.</p>
}
