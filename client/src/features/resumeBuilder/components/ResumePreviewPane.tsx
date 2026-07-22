import { useEffect, useMemo, useRef, useState } from 'react'
import { jsPDF } from 'jspdf'
import type { ResumeBullet, ResumeJson } from '@/features/resumes/types'
import { ResumePreview, type PreviewSectionKey } from '@/features/resumes/components/ResumePreview'
import { Button } from '@/components/ui/button'
import { SaveResumeModal, type SaveResumeChoice } from '@/features/resumeBuilder/components/SaveResumeModal'

interface Props {
  /** The current (draft) résumé shown in the preview. */
  resumeJson: ResumeJson
  /** The résumé as first loaded — the baseline the Changes view diffs against. */
  originalJson: ResumeJson
  /** Title of the résumé currently being edited — shown in the save-choice modal. */
  resumeTitle: string
  /** Unsaved edits exist. */
  dirty: boolean
  /** A save is in flight. */
  saving: boolean
  /** Persist the current draft — either replacing this résumé or as a new one. */
  onSave: (choice: SaveResumeChoice) => Promise<void> | void
  /** Section currently in view in the centre panel — the preview scrolls to follow it. */
  activeSection?: PreviewSectionKey
}

export function ResumePreviewPane({ resumeJson, originalJson, resumeTitle, dirty, saving, onSave, activeSection }: Props) {
  const [showChanges, setShowChanges] = useState(false)
  const [justSaved, setJustSaved] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [showSaveModal, setShowSaveModal] = useState(false)

  // Scroll-sync: mirror the centre panel's active section in the live preview so the two panels
  // stay aligned as the user scrolls. Only on large screens (desktop three-panel layout) — on
  // mobile the panels are separate tabs, so following would just yank the page around.
  const sectionEls = useRef<Partial<Record<PreviewSectionKey, HTMLDivElement | null>>>({})
  const registerPreviewRef = (key: PreviewSectionKey, el: HTMLDivElement | null) => {
    sectionEls.current[key] = el
  }
  useEffect(() => {
    if (!activeSection || showChanges) return
    if (!window.matchMedia('(min-width: 1024px)').matches) return
    const el = sectionEls.current[activeSection]
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [activeSection, showChanges])

  const changes = useMemo(() => diffResume(originalJson, resumeJson), [originalJson, resumeJson])

  const handleSave = async (choice: SaveResumeChoice) => {
    await onSave(choice)
    setJustSaved(true)
    window.setTimeout(() => setJustSaved(false), 2000)
  }

  const handleExport = () => {
    setExporting(true)
    try {
      exportPdf(resumeJson, resumeJson.contact.fullName || 'resume')
    } finally {
      setExporting(false)
    }
  }

  const saveLabel = saving ? 'Saving…' : justSaved && !dirty ? '✓ Saved' : dirty ? 'Save to résumé' : 'Saved'

  return (
    <div className="p-4">
      {/* Sticky toolbar — stays pinned to the top of the pane as the résumé preview scrolls. */}
      <div className="sticky top-0 z-10 -mx-4 -mt-4 mb-3 px-4 pt-4 pb-2 bg-app-panel border-b border-app-border flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-app-faint">Live Preview</p>
        <div className="flex flex-wrap gap-1.5">
          <Button
            type="button"
            variant="ghost"
            onClick={() => setShowChanges((v) => !v)}
            className={`h-auto w-auto text-[11px] px-2.5 py-1 rounded-md border transition-colors ${
              showChanges ? 'bg-app-accent text-white border-app-accent' : 'border-app-border text-app-body hover:bg-app-bg'
            }`}
          >
            Changes{changes.length > 0 ? ` (${changes.length})` : ''}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setShowSaveModal(true)}
            disabled={saving || (!dirty && !justSaved)}
            className={`h-auto w-auto text-[11px] px-2.5 py-1 rounded-md border transition-colors ${
              dirty
                ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                : 'border-app-border text-app-faint cursor-default'
            }`}
          >
            {saveLabel}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => handleExport()}
            disabled={exporting}
            className="h-auto w-auto text-[11px] px-2.5 py-1 rounded-md border border-app-border text-app-body hover:bg-app-bg disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {exporting ? 'Exporting…' : 'Export as PDF'}
          </Button>
        </div>
      </div>

      {showChanges ? (
        <ChangesView changes={changes} />
      ) : (
        <div className="bg-app-panel border border-app-border rounded-lg shadow-sm overflow-hidden">
          <ResumePreview resumeJson={resumeJson} registerSectionRef={registerPreviewRef} />
        </div>
      )}

      {showSaveModal && (
        <SaveResumeModal
          currentTitle={resumeTitle}
          onClose={() => setShowSaveModal(false)}
          onConfirm={handleSave}
        />
      )}
    </div>
  )
}

// ── Changes view ─────────────────────────────────────────────────────────────
type ChangeKind = 'added' | 'removed' | 'changed'
interface Change {
  kind: ChangeKind
  section: string
  detail: string
  /** Original text before the change — only set for 'changed' entries. */
  before?: string
}

const KIND_CONFIG: Record<ChangeKind, { accent: string; badge: string; label: string }> = {
  added:   { accent: 'border-l-emerald-400', badge: 'bg-emerald-50 text-emerald-700', label: 'Added' },
  removed: { accent: 'border-l-red-400',     badge: 'bg-red-50 text-red-600',         label: 'Removed' },
  changed: { accent: 'border-l-amber-400',   badge: 'bg-amber-50 text-amber-700',     label: 'Changed' },
}

// ── Word-level diff ───────────────────────────────────────────────────────────
type DiffToken = { kind: 'same' | 'added' | 'removed'; text: string }

function wordDiff(before: string, after: string): DiffToken[] {
  const a = before.match(/\S+|\s+/g) ?? []
  const b = after.match(/\S+|\s+/g) ?? []
  const m = a.length, n = b.length
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0))
  for (let i = m - 1; i >= 0; i--)
    for (let j = n - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1])
  const out: DiffToken[] = []
  let i = 0, j = 0
  while (i < m || j < n) {
    if (i < m && j < n && a[i] === b[j]) { out.push({ kind: 'same', text: a[i] }); i++; j++ }
    else if (j < n && (i >= m || dp[i][j + 1] >= dp[i + 1][j])) { out.push({ kind: 'added', text: b[j] }); j++ }
    else { out.push({ kind: 'removed', text: a[i] }); i++ }
  }
  return out
}

function InlineDiff({ before, after }: { before: string; after: string }) {
  const tokens = useMemo(() => wordDiff(before, after), [before, after])
  return (
    <p className="text-xs leading-relaxed text-app-ink">
      {tokens.map((t, idx) => {
        if (t.kind === 'same') return <span key={idx}>{t.text}</span>
        if (t.kind === 'added')
          return <mark key={idx} className="bg-emerald-100 text-emerald-800 rounded-sm px-0.5 not-italic">{t.text}</mark>
        return <span key={idx} className="bg-red-50 text-red-500 line-through">{t.text}</span>
      })}
    </p>
  )
}

function ChangesView({ changes }: { changes: Change[] }) {
  if (changes.length === 0) {
    return (
      <div className="bg-app-panel border border-app-border rounded-lg p-6 text-center">
        <p className="text-sm font-medium text-app-body">No changes yet</p>
        <p className="mt-1 text-xs text-app-muted">
          Edits and applied AI suggestions appear here so you can review what changed since you opened this résumé.
        </p>
      </div>
    )
  }
  return (
    <div className="space-y-2">
      {changes.map((c, i) => {
        const cfg = KIND_CONFIG[c.kind]
        return (
          <div key={i} className={`bg-app-panel border border-app-border border-l-4 ${cfg.accent} rounded-lg p-3`}>
            <div className="flex items-center gap-2 mb-1.5">
              <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${cfg.badge}`}>{cfg.label}</span>
              <span className="text-[11px] text-app-muted">{c.section}</span>
            </div>
            {c.before !== undefined
              ? <InlineDiff before={c.before} after={c.detail} />
              : <p className={`text-xs leading-relaxed ${c.kind === 'added' ? 'text-emerald-700' : 'text-red-500'}`}>{c.detail}</p>
            }
          </div>
        )
      })}
    </div>
  )
}

function bulletText(bullets: ResumeBullet[]): Map<string, string> {
  return new Map(bullets.map((b) => [b.id, b.text.trim()]))
}

// Compare two résumés and produce a human-readable change list. Entries are matched by id;
// bullets within a matched entry are matched by id (so an in-place rewrite reads as "Changed").
function diffResume(a: ResumeJson, b: ResumeJson): Change[] {
  const out: Change[] = []

  if (a.summary.text.trim() !== b.summary.text.trim()) {
    out.push({
      kind: 'changed',
      section: 'Summary',
      before: a.summary.text.trim() || '(empty)',
      detail: b.summary.text.trim() || '(cleared)',
    })
  }

  const diffEntries = <T extends { id: string; bullets: ResumeBullet[] }>(
    section: string,
    oldE: T[],
    newE: T[],
    nameOf: (e: T) => string
  ) => {
    const oldById = new Map(oldE.map((e) => [e.id, e]))
    const newById = new Map(newE.map((e) => [e.id, e]))
    for (const e of newE) {
      if (!oldById.has(e.id)) {
        out.push({ kind: 'added', section, detail: `New entry: ${nameOf(e) || 'Untitled'}` })
        continue
      }
      const before = bulletText(oldById.get(e.id)!.bullets)
      const after = bulletText(e.bullets)
      for (const [id, text] of after) {
        if (!text) continue
        if (!before.has(id)) out.push({ kind: 'added', section, detail: `${nameOf(e)}: ${text}` })
        else if (before.get(id) !== text)
          out.push({ kind: 'changed', section, before: `${nameOf(e)}: ${before.get(id)!}`, detail: `${nameOf(e)}: ${text}` })
      }
      for (const [id, text] of before) {
        if (text && !after.has(id)) out.push({ kind: 'removed', section, detail: `${nameOf(e)}: ${text}` })
      }
    }
    for (const e of oldE) {
      if (!newById.has(e.id)) out.push({ kind: 'removed', section, detail: `Removed entry: ${nameOf(e) || 'Untitled'}` })
    }
  }

  diffEntries('Education', a.education, b.education, (e) => e.institution || e.qualification || 'Education')
  diffEntries('Personal Projects', a.personalProjects, b.personalProjects, (e) => e.name || 'Project')
  diffEntries('Professional Experience', a.professionalExperience, b.professionalExperience, (e) =>
    [e.organisation, e.role].filter(Boolean).join(' — ') || 'Experience'
  )

  const listDiff = (section: string, oldL: string[], newL: string[]) => {
    const oldSet = new Set(oldL.map((s) => s.toLowerCase()))
    const newSet = new Set(newL.map((s) => s.toLowerCase()))
    const added = newL.filter((s) => !oldSet.has(s.toLowerCase()))
    const removed = oldL.filter((s) => !newSet.has(s.toLowerCase()))
    if (added.length) out.push({ kind: 'added', section, detail: added.join(', ') })
    if (removed.length) out.push({ kind: 'removed', section, detail: removed.join(', ') })
  }
  listDiff('Skills · Technical', a.skillsInterests.technicalSkills, b.skillsInterests.technicalSkills)
  listDiff('Skills · Tools', a.skillsInterests.tools, b.skillsInterests.tools)
  listDiff('Skills · Interests', a.skillsInterests.interests, b.skillsInterests.interests)

  return out
}

// ── Export as PDF ────────────────────────────────────────────────────────────
// Builds the résumé directly with jsPDF from the structured ResumeJson and
// downloads it via doc.save(). This produces a real, selectable-text (vector)
// PDF straight to the user's computer — no print dialog, no manual "Save as
// PDF" step — and works the same across every browser. We generate from data
// rather than rasterising the DOM because html2canvas cannot parse Tailwind
// v4's oklch()/CSS-layer output.

// Colours mirror the on-screen preview (Tailwind gray scale), as [r, g, b].
const INK = [17, 24, 39] as const // gray-900 — headings / names
const BODY = [55, 65, 81] as const // gray-700 — body text
const MUTED = [107, 114, 128] as const // gray-500 — dates / subtitles
const RULE = [209, 213, 219] as const // gray-300 — section underlines

function dateRangeStr(start?: string, end?: string): string {
  if (start && end) return `${start} – ${end}`
  return start || end || ''
}

function exportPdf(resume: ResumeJson, name = 'resume') {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const margin = 42
  const contentW = pageW - margin * 2
  let y = margin

  // Add a new page if the next block of height `h` would overflow the margin.
  const ensure = (h: number) => {
    if (y + h > pageH - margin) {
      doc.addPage()
      y = margin
    }
  }

  const setFill = (rgb: readonly [number, number, number]) => doc.setTextColor(rgb[0], rgb[1], rgb[2])

  // Wrapped paragraph of text. Returns nothing; advances `y`.
  const paragraph = (
    str: string,
    opts: { size: number; color: readonly [number, number, number]; style?: 'normal' | 'bold' | 'italic'; x?: number; width?: number; lineGap?: number }
  ) => {
    const { size, color, style = 'normal', x = margin, width = contentW, lineGap = 0 } = opts
    doc.setFont('helvetica', style)
    doc.setFontSize(size)
    setFill(color)
    const lines = doc.splitTextToSize(str, width) as string[]
    const lh = size * 1.18 + lineGap
    ensure(lines.length * lh)
    doc.text(lines, x, y)
    y += lines.length * lh
  }

  const sectionHeading = (title: string) => {
    ensure(30)
    y += 12
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10.5)
    setFill(INK)
    doc.text(title.toUpperCase(), margin, y)
    y += 4
    doc.setDrawColor(RULE[0], RULE[1], RULE[2])
    doc.setLineWidth(0.7)
    doc.line(margin, y, margin + contentW, y)
    y += 12
  }

  // A title on the left (bold, may wrap) with an optional date right-aligned on the first line.
  const entryHeader = (left: string, right?: string) => {
    let leftWidth = contentW
    if (right) {
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(9)
      leftWidth = contentW - doc.getTextWidth(right) - 12
    }
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10.5)
    setFill(INK)
    const lines = doc.splitTextToSize(left, leftWidth) as string[]
    const lh = 10.5 * 1.18
    ensure(lines.length * lh)
    const firstLineY = y
    doc.text(lines, margin, y)
    y += lines.length * lh
    if (right) {
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(9)
      setFill(MUTED)
      doc.text(right, margin + contentW, firstLineY, { align: 'right' })
    }
  }

  const bulletList = (bullets: ResumeBullet[]) => {
    const indent = 12
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9.5)
    for (const b of bullets) {
      const t = b.text.trim()
      if (!t) continue
      const lines = doc.splitTextToSize(t, contentW - indent) as string[]
      const lh = 9.5 * 1.18
      ensure(lines.length * lh + 1)
      setFill(BODY)
      doc.text('•', margin + 2, y)
      doc.text(lines, margin + indent, y)
      y += lines.length * lh + 1
    }
  }

  const { contact, summary, education, personalProjects, professionalExperience, skillsInterests } = resume

  // ── Header ──
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(18)
  setFill(INK)
  doc.text((contact.fullName || 'Your Name').toUpperCase(), pageW / 2, y + 6, { align: 'center' })
  y += 22

  const contactLine = [contact.phone, contact.email, contact.linkedin, contact.github, contact.portfolio]
    .filter((x): x is string => Boolean(x && x.trim()))
    .join('  •  ')
  if (contactLine) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9.5)
    setFill(MUTED)
    doc.text(contactLine, pageW / 2, y, { align: 'center' })
    y += 6
  }

  // ── Summary ──
  if (summary.text.trim()) {
    sectionHeading('Summary')
    paragraph(summary.text.trim(), { size: 9.5, color: BODY })
  }

  // ── Education ──
  if (education.length > 0) {
    sectionHeading('Education')
    education.forEach((e) => {
      entryHeader(e.institution || 'Education', dateRangeStr(e.startDate, e.endDate))
      const sub = [e.qualification, e.grade].filter(Boolean).join(' | ')
      if (sub) paragraph(sub, { size: 9.5, color: MUTED, style: 'italic' })
      bulletList(e.bullets)
      y += 4
    })
  }

  // ── Personal Projects ──
  const includedProjects = personalProjects.filter((p) => p.isIncluded)
  if (includedProjects.length > 0) {
    sectionHeading('Personal Projects')
    includedProjects.forEach((p) => {
      const title = p.technologies.length > 0 ? `${p.name} (${p.technologies.join(', ')})` : p.name || 'Project'
      entryHeader(title, dateRangeStr(p.startDate, p.endDate))
      bulletList(p.bullets)
      y += 4
    })
  }

  // ── Professional Experience ──
  const includedExperience = professionalExperience.filter((x) => x.isIncluded)
  if (includedExperience.length > 0) {
    sectionHeading('Professional Experience')
    includedExperience.forEach((x) => {
      const title = [x.organisation, x.location].filter(Boolean).join(' • ') || 'Experience'
      entryHeader(title, dateRangeStr(x.startDate, x.endDate))
      if (x.role) paragraph(x.role, { size: 9.5, color: MUTED, style: 'italic' })
      bulletList(x.bullets)
      y += 4
    })
  }

  // ── Skills & Interests ──
  const { technicalSkills, tools, interests } = skillsInterests
  if (technicalSkills.length || tools.length || interests.length) {
    sectionHeading('Skills & Interests')
    const skillRow = (label: string, items: string[]) => {
      if (items.length === 0) return
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(9.5)
      setFill(BODY)
      const labelText = `${label}: `
      const labelW = doc.getTextWidth(labelText)
      doc.setFont('helvetica', 'normal')
      const lines = doc.splitTextToSize(items.join(', '), contentW - labelW) as string[]
      const lh = 9.5 * 1.18
      ensure(lines.length * lh)
      doc.setFont('helvetica', 'bold')
      doc.text(labelText, margin, y)
      doc.setFont('helvetica', 'normal')
      doc.text(lines, margin + labelW, y)
      y += lines.length * lh
    }
    skillRow('Technical', technicalSkills)
    skillRow('Tools', tools)
    skillRow('Interests', interests)
  }

  const safeName = (name || 'resume').trim().replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, '_') || 'resume'
  doc.save(`${safeName}.pdf`)
}
