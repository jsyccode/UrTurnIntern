import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { ResumeJson } from '@/features/resumes/types'
import type { PreviewSectionKey } from '@/features/resumes/components/ResumePreview'
import type { TailorChatMessage, TailorSuggestion, TailorTarget } from '@/features/resumeBuilder/types'
import type { ReqItem, ResumeSectionKey, ScoringViewModel } from '@/features/resumeBuilder/scoringViewModel'
import { SECTION_ORDER, SECTION_LABELS } from '@/features/resumeBuilder/scoringViewModel'
import { ResumePreviewPane } from '@/features/resumeBuilder/components/ResumePreviewPane'
import type { SaveResumeChoice } from '@/features/resumeBuilder/components/SaveResumeModal'
import { Button } from '@/components/ui/button'
import mascotFace from '@/assets/mascot-face.png'

/** Where an applied suggestion can be written within a multi-entry section. */
export interface ApplyTarget {
  id: string
  label: string
}

type ChatSendFn = (
  section: ResumeSectionKey,
  messages: { role: 'user' | 'assistant'; content: string }[],
  targetRequirements?: TailorTarget[]
) => Promise<{ reply: string; suggestions: TailorSuggestion[] }>

type ApplySuggestionFn = (
  section: ResumeSectionKey,
  text: string,
  targetId: string | null,
  replaces?: string
) => Promise<void>

// Apply writes back differently per section (summary replaces, others add/rewrite) — label honestly.
const APPLY_LABEL: Partial<Record<ResumeSectionKey, string>> = {
  summary: 'Replace summary',
  skillsInterests: 'Add to skills',
  education: 'Apply to résumé',
  personalProjects: 'Apply to résumé',
  professionalExperience: 'Apply to résumé',
}

// Sections backed by a list of entries — an applied (new) bullet needs a target entry.
const ENTRY_SECTIONS: ResumeSectionKey[] = ['education', 'personalProjects', 'professionalExperience']

function applyTargetsFor(section: ResumeSectionKey, resumeJson: ResumeJson): ApplyTarget[] {
  if (section === 'education')
    return resumeJson.education.map((e) => ({ id: e.id, label: e.institution || e.qualification || 'Education entry' }))
  if (section === 'personalProjects')
    return resumeJson.personalProjects.map((p) => ({ id: p.id, label: p.name || 'Untitled project' }))
  if (section === 'professionalExperience')
    return resumeJson.professionalExperience.map((x) => ({
      id: x.id,
      label: [x.organisation, x.role].filter(Boolean).join(' — ') || 'Experience entry',
    }))
  return []
}

// Build a concise, editable opening instruction for the section's tailor chat. It names the exact
// requirements that scored low and tells the assistant HOW to lift them to FULL credit in a way that
// matches how this section is written back (rewrite a bullet in place / refresh the summary / extend
// skills) — so the first turn yields a usable rewrite instead of a vague "improve this".
function prefillPrompt(section: ResumeSectionKey, gaps: ReqItem[]): string {
  const targets = gaps.filter((g) => g.state === 'weak' || g.state === 'missing')
  if (targets.length === 0) return ''
  // Partials are liftable by rewriting an existing line, so lead with them; still name every gap so
  // the AI can surface any truthful evidence for the rest.
  const rank = (s: ReqItem['state']) => (s === 'weak' ? 0 : 1)
  const list = [...targets].sort((a, b) => rank(a.state) - rank(b.state)).map((g) => g.label).join(', ')

  switch (section) {
    case 'summary':
      return `Rewrite my summary so it naturally reflects the strengths this job is looking for — ${list} — in 2–4 tight sentences. Lead with my most relevant, real experience and only use what's truthfully in my résumé; don't invent anything.`
    case 'skillsInterests':
      return `Add these to my skills: ${list}. Include any I genuinely have — whether they're already shown in my experience or projects, or I've studied or used them before. Skip only the ones I can't truthfully claim.`
    default:
      return `Rewrite the most relevant existing bullet in my ${SECTION_LABELS[section]} for each of these so the skill is clearly demonstrated in context — what I did, how I did it, and the impact — instead of just named: ${list}. Only add a brand-new bullet if nothing existing fits, and use only what's truthfully already in my résumé.`
  }
}

// The section's weak/missing gaps, shaped for the tailor service so it can target the exact line.
function targetsFor(gaps: ReqItem[]): TailorTarget[] {
  return gaps
    .filter((g) => g.state === 'weak' || g.state === 'missing')
    .map((g) => ({
      label: g.label,
      evidence: g.evidence ?? '',
      reason: g.reason ?? '',
      state: g.state === 'missing' ? 'missing' : 'weak',
    }))
}

// The right panel is a single slot: at most one of AI Chat / Preview is shown at a time. `null` means
// both are collapsed and only the little tab bubbles are visible.
export type RightPanelKey = 'chat' | 'preview' | null

// ── Right panel (AI chat OR preview) as an in-flow third column ────────────────
// A slim vertical tab rail (AI Chat teal, Preview orange) is pinned to the page's right edge and
// always visible. Tapping a tab opens the matching panel as a real column that takes an equal third
// of the width (Score | Résumé | Panel) — it pushes the other columns rather than floating over them.
// One panel at a time; tapping a tab replaces whatever's open, and tapping the active tab (or the
// panel's ✕) collapses it back to just the rail. On mobile the page's own tab bar drives it
// (`mobileVisible`).
export function TailorPanel({
  active,
  onActiveChange,
  mobileVisible,
  chatSection,
  onChatSectionChange,
  selectedReqKey,
  vm,
  resumeJson,
  onChatSend,
  onApplySuggestion,
  originalJson,
  resumeTitle,
  dirty,
  saving,
  onSave,
  activeSection,
}: {
  /** Desktop: which panel is open (null = collapsed to just the bubbles). */
  active: RightPanelKey
  onActiveChange: (next: RightPanelKey) => void
  /** Mobile: which panel the page's tab bar is showing (null = neither). */
  mobileVisible: RightPanelKey
  chatSection: ResumeSectionKey | null
  onChatSectionChange: (section: ResumeSectionKey) => void
  /** The requirement the user last selected — surfaced as the chat's "Currently fixing" target. */
  selectedReqKey?: string
  vm: ScoringViewModel | null
  resumeJson: ResumeJson
  onChatSend: ChatSendFn
  onApplySuggestion: ApplySuggestionFn
  originalJson: ResumeJson
  /** Title of the résumé currently being edited — shown in the save-choice modal. */
  resumeTitle: string
  dirty: boolean
  saving: boolean
  onSave: (choice: SaveResumeChoice) => Promise<void> | void
  activeSection?: PreviewSectionKey
}) {
  // Built once, reused in both the mobile in-flow panel and the desktop floating card (only one is
  // ever visible at a time, so the idle copy just sits hidden).
  const chatEl = (
    <TailorChat
      section={chatSection ?? SECTION_ORDER[0]}
      onSectionChange={onChatSectionChange}
      selectedReqKey={selectedReqKey}
      vm={vm}
      resumeJson={resumeJson}
      onChatSend={onChatSend}
      onApplySuggestion={onApplySuggestion}
    />
  )
  const previewEl = (
    <ResumePreviewPane
      resumeJson={resumeJson}
      originalJson={originalJson}
      resumeTitle={resumeTitle}
      dirty={dirty}
      saving={saving}
      onSave={onSave}
      activeSection={activeSection}
    />
  )

  return (
    <>
      {/* MOBILE: full-width panel shown under the page's AI / Preview tabs. */}
      <div className={`lg:hidden ${mobileVisible ? 'flex flex-1' : 'hidden'} min-w-0 flex-col bg-app-bg`}>
        {mobileVisible === 'chat' && <div className="flex-1 min-h-0 flex flex-col">{chatEl}</div>}
        {mobileVisible === 'preview' && <div className="flex-1 min-h-0 overflow-y-auto">{previewEl}</div>}
      </div>

      {/* DESKTOP: an in-flow right column. When a panel is open it claims an equal third of the row
          (Score | Résumé | Panel), pushing the other columns instead of floating over them; the slim
          colour-filled tab rail sits on its right edge and stays visible even when collapsed. */}
      <div className={`hidden lg:flex min-h-0 ${active ? 'flex-1 min-w-0' : ''}`}>
        {active === 'chat' && (
          <SidePanel
            accent="teal"
            title={
              <>
                <img src={mascotFace} alt="" aria-hidden className="inline-block h-4 w-4 rounded-full object-cover align-[-3px]" />{' '}
                Chat with Smufasa
              </>
            }
            onClose={() => onActiveChange(null)}
          >
            <div className="flex-1 min-h-0 flex flex-col">{chatEl}</div>
          </SidePanel>
        )}
        {active === 'preview' && (
          <SidePanel accent="orange" title="Preview & Changes" onClose={() => onActiveChange(null)}>
            <div className="flex-1 min-h-0 overflow-y-auto">{previewEl}</div>
          </SidePanel>
        )}

        <div className="flex flex-col gap-2 shrink-0 self-start py-3 pr-1">
          <VerticalTab
            label="Chat with Smufasa"
            accent="teal"
            active={active === 'chat'}
            onClick={() => onActiveChange(active === 'chat' ? null : 'chat')}
          />
          <VerticalTab
            label="Preview"
            accent="orange"
            active={active === 'preview'}
            onClick={() => onActiveChange(active === 'preview' ? null : 'preview')}
          />
        </div>
      </div>
    </>
  )
}

const ACCENT_HEADER: Record<'teal' | 'orange', string> = {
  teal: 'bg-teal-50 text-teal-700 border-teal-100',
  orange: 'bg-orange-50 text-orange-700 border-orange-100',
}

const TAB_FILL: Record<'teal' | 'orange', string> = {
  teal: 'bg-teal-600 hover:bg-teal-700',
  orange: 'bg-orange-500 hover:bg-orange-600',
}

// A slim colour-filled vertical rail tab, rounded on its left edge like a tab attached to the page's
// right side. Always coloured; a ring marks the one whose panel is open.
function VerticalTab({
  label,
  accent,
  active,
  onClick,
}: {
  label: string
  accent: 'teal' | 'orange'
  active: boolean
  onClick: () => void
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={onClick}
      title={active ? `Close ${label}` : `Open ${label}`}
      className={`h-auto w-auto pointer-events-auto w-9 h-48 rounded-l-xl shadow-md flex items-center justify-center text-white transition-colors ${TAB_FILL[accent]} ${
        active ? 'ring-2 ring-app-deep/40' : ''
      }`}
    >
      <span className="text-[11px] font-bold uppercase tracking-wider [writing-mode:vertical-rl] rotate-180">
        {label}
      </span>
    </Button>
  )
}

// The in-flow sidebar column that opens beside the tab rail — it takes an equal third of the row
// (flex-1) and fills its height, its body scrolling internally so the header stays pinned.
function SidePanel({
  accent,
  title,
  onClose,
  children,
}: {
  accent: 'teal' | 'orange'
  title: ReactNode
  onClose: () => void
  children: ReactNode
}) {
  return (
    <div className="flex-1 min-w-0 flex flex-col border-l border-app-border bg-app-panel overflow-hidden">
      <div className={`flex items-center justify-between px-3 h-10 border-b shrink-0 ${ACCENT_HEADER[accent]}`}>
        <span className="text-[11px] font-semibold uppercase tracking-wide">{title}</span>
        <Button
          type="button"
          variant="ghost"
          onClick={onClose}
          className="h-auto w-auto opacity-70 hover:opacity-100 px-1.5 py-0.5 rounded hover:bg-black/5"
          title="Close"
        >
          ✕
        </Button>
      </div>
      {children}
    </div>
  )
}

// ── Tailor chat ───────────────────────────────────────────────────────────────
// Owns the per-section conversation state (threads, drafts, applied markers). The active section is
// driven from the parent (the résumé panel's "Tailor with AI" buttons) but can also be switched here.
function TailorChat({
  section,
  onSectionChange,
  selectedReqKey,
  vm,
  resumeJson,
  onChatSend,
  onApplySuggestion,
}: {
  section: ResumeSectionKey
  onSectionChange: (section: ResumeSectionKey) => void
  selectedReqKey?: string
  vm: ScoringViewModel | null
  resumeJson: ResumeJson
  onChatSend: ChatSendFn
  onApplySuggestion: ApplySuggestionFn
}) {
  const gapsBySection = new Map((vm?.tailoringBySection ?? []).map((g) => [g.section, g.items]))

  // The requirement the user selected from the score/résumé panes, when it belongs to the section
  // currently being tailored — shown as a "Currently fixing" target so the assistant reads as guided.
  const fixingTarget =
    (vm
      ? [...vm.weakMatches, ...vm.missingMustHaves, ...vm.missingNiceToHaves, ...vm.strongMatches]
      : []
    ).find((i) => i.reqKey === selectedReqKey && i.section === section)

  const [threads, setThreads] = useState<Record<string, TailorChatMessage[]>>({})
  const [inputs, setInputs] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<ResumeSectionKey | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [appliedKeys, setAppliedKeys] = useState<Record<string, boolean>>({})
  // The prefill text we last auto-generated per section — used to tell an UNTOUCHED prefill (safe to
  // refresh when the gaps change) from one the user has edited (must be preserved).
  const autoFilledRef = useRef<Record<string, string>>({})

  // Keep the active section's prefilled prompt in sync with its CURRENT gaps — so accepting/rejecting
  // a requirement (or any re-score) updates the suggested prompt instead of leaving a stale list, and
  // never overwrites text the user has actually edited.
  const openGapSig = (gapsBySection.get(section) ?? []).map((g) => g.reqKey).join('|')
  useEffect(() => {
    const pre = prefillPrompt(section, gapsBySection.get(section) ?? [])
    setInputs((s) => {
      const current = s[section]
      const pristine =
        current === undefined || current.trim() === '' || current === autoFilledRef.current[section]
      if (!pristine || current === pre) return s
      autoFilledRef.current[section] = pre
      return { ...s, [section]: pre }
    })
    // gapsBySection is derived from vm each render; openGapSig captures the part we depend on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, openGapSig])

  const messages = threads[section] ?? []
  const input = inputs[section] ?? ''
  const isBusy = busy === section
  const error = errors[section]
  const applyTargets = applyTargetsFor(section, resumeJson)
  const needsTarget = ENTRY_SECTIONS.includes(section)

  const taRef = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = taRef.current
    if (el) {
      el.style.height = 'auto'
      el.style.height = `${Math.min(el.scrollHeight, 180)}px`
    }
  }, [input])

  // `explicitText` lets a UI affordance (e.g. "Try another version") send a fixed message without
  // touching — or racing — the input box; otherwise we send (and clear) what the user typed.
  const sendChat = async (explicitText?: string) => {
    const text = (explicitText ?? inputs[section] ?? '').trim()
    if (!text || busy) return
    const thread: TailorChatMessage[] = [...(threads[section] ?? []), { role: 'user', content: text }]
    setThreads((s) => ({ ...s, [section]: thread }))
    if (explicitText === undefined) setInputs((s) => ({ ...s, [section]: '' }))
    setErrors((s) => ({ ...s, [section]: '' }))
    setBusy(section)
    try {
      const wire = thread.map((m) => ({ role: m.role, content: m.content }))
      const res = await onChatSend(section, wire, targetsFor(gapsBySection.get(section) ?? []))
      setThreads((s) => ({
        ...s,
        [section]: [...(s[section] ?? []), { role: 'assistant', content: res.reply, suggestions: res.suggestions }],
      }))
    } catch (err) {
      setErrors((s) => ({ ...s, [section]: err instanceof Error ? err.message : 'Failed to reach the AI' }))
    } finally {
      setBusy(null)
    }
  }

  const applySuggestion = async (sug: TailorSuggestion, key: string) => {
    // A contextual rewrite (replaces set) lands on its own line; only a NEW bullet needs a target.
    const needTgt = needsTarget && !sug.replaces
    // New bullets go to the section's first entry (the "add new bullets to" picker was removed).
    const targetId = needTgt ? applyTargets[0]?.id ?? null : null
    if (needTgt && !targetId) {
      setErrors((s) => ({ ...s, [section]: 'Add an entry to this section first, then apply.' }))
      return
    }
    try {
      await onApplySuggestion(section, sug.text, targetId, sug.replaces)
      setAppliedKeys((s) => ({ ...s, [key]: true }))
    } catch (err) {
      setErrors((s) => ({ ...s, [section]: err instanceof Error ? err.message : 'Could not apply that.' }))
    }
  }

  return (
    <div className="flex flex-col h-full min-h-0 bg-teal-50/40">
      {/* Section selector — pick which résumé section to tailor. */}
      <div className="px-3 py-2 border-b border-teal-100 shrink-0 flex items-center gap-2">
        <span className="text-[11px] text-teal-600 shrink-0">Tailoring</span>
        <select
          value={section}
          onChange={(e) => onSectionChange(e.target.value as ResumeSectionKey)}
          className="flex-1 border border-teal-200 rounded-lg px-2 py-1 text-[11px] bg-app-panel text-teal-800 font-medium"
        >
          {SECTION_ORDER.map((key) => {
            const n = (gapsBySection.get(key) ?? []).length
            return (
              <option key={key} value={key}>
                {SECTION_LABELS[key]}
                {n > 0 ? ` — ${n} to tailor` : ''}
              </option>
            )
          })}
        </select>
      </div>

      {fixingTarget && (
        <div className="px-3 py-2 border-b border-teal-100 bg-teal-50 shrink-0">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-teal-600">Currently fixing</p>
          <p className="text-[12px] font-medium text-app-ink">{fixingTarget.label}</p>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3">
        {messages.length === 0 && !isBusy && (
          <p className="text-xs leading-relaxed text-app-muted">
            Describe how to tailor this section, or send the suggested prompt below. The AI only uses what’s
            truthfully in your résumé and rewrites existing lines in place.
          </p>
        )}
        {messages.map((m, i) =>
          m.role === 'user' ? (
            <div key={i} className="flex justify-end">
              <p className="max-w-[85%] rounded-lg bg-teal-600 px-3 py-2 text-[13px] leading-relaxed text-white whitespace-pre-wrap break-words">
                {m.content}
              </p>
            </div>
          ) : (
            <div key={i} className="space-y-2">
              <div className="max-w-[90%] rounded-lg rounded-tl-sm bg-app-panel border border-teal-200 shadow-sm px-3 py-2.5">
                <p className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-teal-600">
                  <img src={mascotFace} alt="" aria-hidden className="h-3.5 w-3.5 rounded-full object-cover" /> Smufasa
                </p>
                <p className="text-[13px] leading-relaxed text-app-ink whitespace-pre-wrap break-words">{m.content}</p>
              </div>
              {(m.suggestions ?? []).map((sug, j) => {
                const key = `${section}-${i}-${j}`
                const applied = appliedKeys[key]
                return (
                  <div key={key} className="ml-2 rounded-md border border-teal-200 bg-app-panel p-2">
                    {sug.replaces ? (
                      <div className="mb-1.5 space-y-1">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-app-faint">Rewrites your line</p>
                        <p className="text-xs text-app-faint line-through whitespace-pre-wrap break-words">{sug.replaces}</p>
                        <p className="text-[13px] leading-relaxed text-app-ink whitespace-pre-wrap break-words">{sug.text}</p>
                      </div>
                    ) : (
                      <p className="text-[13px] leading-relaxed whitespace-pre-wrap break-words text-app-ink">{sug.text}</p>
                    )}
                    <div className="mt-1.5 flex items-center gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => void navigator.clipboard?.writeText(sug.text)}
                        className="h-auto w-auto text-[11px] px-2 py-0.5 rounded border border-app-border text-app-body hover:bg-app-bg"
                      >
                        Copy
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={applied}
                        onClick={() => void applySuggestion(sug, key)}
                        className={`h-auto w-auto text-[11px] px-2 py-0.5 rounded ${
                          applied
                            ? 'bg-app-success/10 text-app-success border border-app-success/20 cursor-default'
                            : 'bg-teal-600 text-white hover:bg-teal-700'
                        }`}
                        title={
                          sug.replaces
                            ? 'Rewrites the matching line in place'
                            : section === 'summary'
                              ? 'Replaces your whole summary with this version'
                              : 'Adds this to your résumé'
                        }
                      >
                        {applied
                          ? '✓ Applied'
                          : sug.replaces
                            ? 'Rewrite line'
                            : APPLY_LABEL[section] ?? 'Apply to résumé'}
                      </Button>
                      {section === 'summary' && (
                        <Button
                          type="button"
                          variant="ghost"
                          disabled={isBusy}
                          onClick={() =>
                            void sendChat('Give me a different version of the summary — same facts, different phrasing.')
                          }
                          className="h-auto w-auto text-[11px] px-2 py-0.5 rounded border border-app-border text-app-body hover:bg-app-bg disabled:opacity-50"
                          title="Ask the AI for a different phrasing of this summary"
                        >
                          Try another version
                        </Button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )
        )}
        {isBusy && <p className="text-[11px] text-teal-600">Thinking…</p>}
        {error && <p className="text-[11px] text-app-danger">{error}</p>}
      </div>

      <div className="border-t border-teal-100 p-3 space-y-2 shrink-0 bg-teal-50/40">
        <div className="flex items-end gap-2">
          <textarea
            ref={taRef}
            value={input}
            onChange={(e) => setInputs((s) => ({ ...s, [section]: e.target.value }))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                void sendChat()
              }
            }}
            rows={3}
            placeholder="Tell the AI how to tailor this section…"
            className="flex-1 resize-none min-h-[64px] max-h-44 overflow-y-auto border border-app-border rounded-lg px-3 py-2 text-[13px] leading-relaxed bg-app-panel focus:outline-none focus:ring-1 focus:ring-teal-300"
          />
          <Button
            type="button"
            variant="ghost"
            onClick={() => void sendChat()}
            disabled={isBusy || !input.trim()}
            className="h-auto text-xs px-4 py-2.5 rounded-lg bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-40 shrink-0 self-stretch"
          >
            Send
          </Button>
        </div>
        <p className="text-[10px] text-app-faint">Enter to send · Shift + Enter for a new line</p>
      </div>
    </div>
  )
}
