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
  met: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  weak: 'bg-amber-50 text-amber-700 border-amber-200',
  missing: 'bg-red-50 text-red-700 border-red-200',
}
const STATE_LABEL: Record<ReqItem['state'], string> = { met: 'Met', weak: 'Partial', missing: 'Preferred' }

// A missing must-have (required requirement the résumé doesn't meet) is the most critical gap, so it
// carries a distinct, stronger sign — a solid red "Critical" pill — matching the score panel and
// setting it apart from the lighter "Preferred" badge used for nice-to-have (technical) gaps.
function gapPill(item: Pick<ReqItem, 'state' | 'origin'>): { className: string; label: string } {
  if (item.state === 'missing' && item.origin === 'required') {
    return { className: 'bg-red-600 text-white border-red-600', label: 'Critical' }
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
        <h2 className="text-sm font-bold text-gray-900">Your résumé</h2>
        <p className="text-xs text-gray-500">Click any line to edit it — changes save automatically.</p>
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
            className={`scroll-mt-4 rounded-xl border bg-white transition-all ${
              isActive ? 'border-teal-400 ring-1 ring-teal-200 shadow-lg' : 'border-gray-300 shadow-md'
            }`}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-2.5 border-b border-gray-100 bg-white/95 backdrop-blur rounded-t-xl">
              <div className="flex items-center gap-2">
                <h3 className="text-[12px] font-bold uppercase tracking-wide text-gray-500">{SECTION_LABELS[key]}</h3>
                {gaps.length > 0 && (
                  <span className="text-[11px] text-amber-600 font-medium">{gaps.length} to tailor</span>
                )}
              </div>
              <button
                type="button"
                onClick={() => onTailorSection(key)}
                className={`text-[11px] px-3 py-1.5 rounded-lg ${
                  isTailoring
                    ? 'bg-teal-100 text-teal-700 border border-teal-300'
                    : 'bg-teal-600 text-white hover:bg-teal-700'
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
                <div className="mt-3 border-t border-gray-100 pt-3 space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">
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
    ? 'border-red-300 border-l-4 border-l-red-600 bg-red-100/70 hover:bg-red-100'
    : isMissing
      ? 'border-red-200 border-l-4 border-l-red-400 bg-red-50/50 hover:bg-red-50'
      : 'border-amber-200 border-l-4 border-l-amber-400 bg-amber-50/60 hover:bg-amber-50'
  const pill = gapPill(item)
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`w-full text-left rounded-lg border p-2.5 transition-colors ${
        highlighted ? 'border-teal-400 ring-1 ring-teal-200 bg-teal-50/40' : restTone
      }`}
    >
      <div className="flex items-center gap-2">
        <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${pill.className}`}>
          {pill.label}
        </span>
        <span className="text-sm font-medium text-gray-800">{item.label}</span>
      </div>
      {item.reason && <p className="mt-1 text-[11px] leading-snug text-gray-500">{item.reason}</p>}
      {item.state === 'weak' && item.evidence && (
        <p className="mt-1 text-[11px] text-emerald-600">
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
      <mark className="bg-amber-200/80 rounded px-0.5">{text.slice(start, end)}</mark>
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
    const shared = `w-full bg-gray-100 rounded-sm outline-none ring-1 ring-gray-300 px-1 -mx-1 ${className ?? ''}`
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
      className={`cursor-text rounded-sm hover:bg-gray-100/70 focus:bg-gray-100/70 outline-none ${
        singleLine ? '' : 'whitespace-pre-wrap'
      } ${className ?? ''}`}
    >
      {value ? <Highlight text={value} query={query} /> : <span className="text-gray-300 italic">{placeholder}</span>}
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
        className={`block w-full resize-none whitespace-pre-wrap bg-gray-100 rounded-sm outline-none ring-1 ring-gray-300 px-1 -mx-1 ${className ?? ''}`}
      />
    )
  }
  return (
    <span
      tabIndex={0}
      role="textbox"
      onClick={() => setEditing(true)}
      onFocus={() => setEditing(true)}
      className={`cursor-text rounded-sm hover:bg-gray-100/70 focus:bg-gray-100/70 outline-none ${className ?? ''}`}
    >
      {value.length ? (
        <Highlight text={value.join(', ')} query={query} />
      ) : (
        <span className="text-gray-300 italic">{placeholder}</span>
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
    <ul className="mt-1.5 list-disc pl-5 space-y-1.5 text-[13.5px] leading-[1.55] text-gray-700 marker:text-gray-400">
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
              className="opacity-0 group-hover/bullet:opacity-100 text-gray-300 hover:text-red-500 text-xs shrink-0"
            >
              ✕
            </button>
          </span>
        </li>
      ))}
      <li className="list-none -ml-5">
        <button type="button" onClick={add} className="text-[11px] text-gray-500 hover:text-gray-700">
          + Add bullet
        </button>
      </li>
    </ul>
  )
}

function IncludeToggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-1 text-[10px] text-gray-400 shrink-0 cursor-pointer">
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
        className="text-[13px] leading-relaxed text-gray-700"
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
          <div key={e.id} className={i > 0 ? 'pt-4 border-t border-gray-100' : ''}>
            <InlineText value={e.institution} onChange={(v) => update(e.id, { institution: v })} query={highlight} placeholder="Institution" className="text-[13px] font-semibold text-gray-900" />
            <p className="text-[12px] text-gray-600 italic">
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
          <div key={p.id} className={`${i > 0 ? 'pt-4 border-t border-gray-100' : ''} ${p.isIncluded ? '' : 'opacity-50'}`}>
            <div className="flex items-center justify-between gap-2">
              <InlineText value={p.name} onChange={(v) => update(p.id, { name: v })} query={highlight} placeholder="Project name" className="text-[13px] font-semibold text-gray-900 flex-1" />
              <IncludeToggle checked={p.isIncluded} onChange={(v) => update(p.id, { isIncluded: v })} />
            </div>
            <p className="text-[12px] text-gray-600 italic">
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
          <div key={x.id} className={`${i > 0 ? 'pt-4 border-t border-gray-100' : ''} ${x.isIncluded ? '' : 'opacity-50'}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-gray-900 flex-1">
                <InlineText value={x.organisation} onChange={(v) => update(x.id, { organisation: v })} query={highlight} placeholder="Organisation" singleLine />
                {x.location ? ' • ' : ''}
                <InlineText value={x.location ?? ''} onChange={(v) => update(x.id, { location: v })} placeholder="Location" singleLine className="font-normal text-gray-500" />
              </span>
              <IncludeToggle checked={x.isIncluded} onChange={(v) => update(x.id, { isIncluded: v })} />
            </div>
            <p className="text-[12px] text-gray-600 italic">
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
    <div className="text-[13px] text-gray-700 space-y-1">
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
  return <p className="text-sm text-gray-400 italic">This section is empty — add entries in the full editor.</p>
}
