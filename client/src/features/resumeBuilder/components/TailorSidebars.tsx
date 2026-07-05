import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { ResumeJson } from '@/features/resumes/types'
import type { PreviewSectionKey } from '@/features/resumes/components/ResumePreview'
import type { TailorChatMessage, TailorSuggestion, TailorTarget } from '@/features/resumeBuilder/types'
import type { ReqItem, ResumeSectionKey, ScoringViewModel } from '@/features/resumeBuilder/scoringViewModel'
import { SECTION_ORDER, SECTION_LABELS } from '@/features/resumeBuilder/scoringViewModel'
import { ResumePreviewPane } from '@/features/resumeBuilder/components/ResumePreviewPane'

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
  vm,
  resumeJson,
  onChatSend,
  onApplySuggestion,
  tailoringRemaining,
  originalJson,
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
  vm: ScoringViewModel | null
  resumeJson: ResumeJson
  onChatSend: ChatSendFn
  onApplySuggestion: ApplySuggestionFn
  tailoringRemaining?: number
  originalJson: ResumeJson
  dirty: boolean
  saving: boolean
  onSave: () => Promise<void> | void
  activeSection?: PreviewSectionKey
}) {
  // Built once, reused in both the mobile in-flow panel and the desktop floating card (only one is
  // ever visible at a time, so the idle copy just sits hidden).
  const chatEl = (
    <TailorChat
      section={chatSection ?? SECTION_ORDER[0]}
      onSectionChange={onChatSectionChange}
      vm={vm}
      resumeJson={resumeJson}
      onChatSend={onChatSend}
      onApplySuggestion={onApplySuggestion}
      tailoringRemaining={tailoringRemaining}
    />
  )
  const previewEl = (
    <ResumePreviewPane
      resumeJson={resumeJson}
      originalJson={originalJson}
      dirty={dirty}
      saving={saving}
      onSave={onSave}
      activeSection={activeSection}
    />
  )

  return (
    <>
      {/* MOBILE: full-width panel shown under the page's AI / Preview tabs. */}
      <div className={`lg:hidden ${mobileVisible ? 'flex flex-1' : 'hidden'} min-w-0 flex-col bg-gray-50`}>
        {mobileVisible === 'chat' && <div className="flex-1 min-h-0 flex flex-col">{chatEl}</div>}
        {mobileVisible === 'preview' && <div className="flex-1 min-h-0 overflow-y-auto">{previewEl}</div>}
      </div>

      {/* DESKTOP: an in-flow right column. When a panel is open it claims an equal third of the row
          (Score | Résumé | Panel), pushing the other columns instead of floating over them; the slim
          colour-filled tab rail sits on its right edge and stays visible even when collapsed. */}
      <div className={`hidden lg:flex min-h-0 ${active ? 'flex-1 min-w-0' : ''}`}>
        {active === 'chat' && (
          <SidePanel accent="teal" title="✨ AI Chat" onClose={() => onActiveChange(null)}>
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
            label="AI Chat"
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
    <button
      type="button"
      onClick={onClick}
      title={active ? `Close ${label}` : `Open ${label}`}
      className={`pointer-events-auto w-9 h-36 rounded-l-xl shadow-md flex items-center justify-center text-white transition-colors ${TAB_FILL[accent]} ${
        active ? 'ring-2 ring-gray-800/40' : ''
      }`}
    >
      <span className="text-[11px] font-bold uppercase tracking-wider [writing-mode:vertical-rl] rotate-180">
        {label}
      </span>
    </button>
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
  title: string
  onClose: () => void
  children: ReactNode
}) {
  return (
    <div className="flex-1 min-w-0 flex flex-col border-l border-gray-200 bg-white overflow-hidden">
      <div className={`flex items-center justify-between px-3 h-10 border-b shrink-0 ${ACCENT_HEADER[accent]}`}>
        <span className="text-[11px] font-semibold uppercase tracking-wide">{title}</span>
        <button
          type="button"
          onClick={onClose}
          className="opacity-70 hover:opacity-100 px-1.5 py-0.5 rounded hover:bg-black/5"
          title="Close"
        >
          ✕
        </button>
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
  vm,
  resumeJson,
  onChatSend,
  onApplySuggestion,
  tailoringRemaining,
}: {
  section: ResumeSectionKey
  onSectionChange: (section: ResumeSectionKey) => void
  vm: ScoringViewModel | null
  resumeJson: ResumeJson
  onChatSend: ChatSendFn
  onApplySuggestion: ApplySuggestionFn
  tailoringRemaining?: number
}) {
  const gapsBySection = new Map((vm?.tailoringBySection ?? []).map((g) => [g.section, g.items]))

  const [threads, setThreads] = useState<Record<string, TailorChatMessage[]>>({})
  const [inputs, setInputs] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<ResumeSectionKey | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [targets, setTargets] = useState<Record<string, string>>({})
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
  const targetValue = targets[section] ?? applyTargets[0]?.id ?? ''
  const outOfBudget = tailoringRemaining === 0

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
    const targetId = needTgt ? targets[section] ?? applyTargets[0]?.id ?? null : null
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
          className="flex-1 border border-teal-200 rounded-lg px-2 py-1 text-[11px] bg-white text-teal-800 font-medium"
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

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3">
        {messages.length === 0 && !isBusy && (
          <p className="text-xs leading-relaxed text-gray-500">
            Describe how to tailor this section, or send the suggested prompt below. The AI only uses what’s
            truthfully in your résumé and rewrites existing lines in place.
          </p>
        )}
        {messages.map((m, i) =>
          m.role === 'user' ? (
            <div key={i} className="flex justify-end">
              <p className="max-w-[85%] rounded-lg bg-teal-600 px-3 py-1.5 text-xs text-white whitespace-pre-wrap">
                {m.content}
              </p>
            </div>
          ) : (
            <div key={i} className="space-y-2">
              <p className="max-w-[90%] rounded-lg bg-white border border-gray-200 px-3 py-1.5 text-xs text-gray-700 whitespace-pre-wrap">
                {m.content}
              </p>
              {(m.suggestions ?? []).map((sug, j) => {
                const key = `${section}-${i}-${j}`
                const applied = appliedKeys[key]
                return (
                  <div key={key} className="ml-2 rounded-md border border-teal-200 bg-white p-2">
                    {sug.replaces ? (
                      <div className="mb-1.5 space-y-1">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Rewrites your line</p>
                        <p className="text-[11px] text-gray-400 line-through whitespace-pre-wrap">{sug.replaces}</p>
                        <p className="text-xs text-gray-800 whitespace-pre-wrap">{sug.text}</p>
                      </div>
                    ) : (
                      <p className="text-xs whitespace-pre-wrap text-gray-800">{sug.text}</p>
                    )}
                    <div className="mt-1.5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void navigator.clipboard?.writeText(sug.text)}
                        className="text-[11px] px-2 py-0.5 rounded border border-gray-200 text-gray-600 hover:bg-gray-50"
                      >
                        Copy
                      </button>
                      <button
                        type="button"
                        disabled={applied}
                        onClick={() => void applySuggestion(sug, key)}
                        className={`text-[11px] px-2 py-0.5 rounded ${
                          applied
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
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
                      </button>
                      {section === 'summary' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void sendChat('Give me a different version of the summary — same facts, different phrasing.')
                          }
                          className="text-[11px] px-2 py-0.5 rounded border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-50"
                          title="Ask the AI for a different phrasing of this summary"
                        >
                          Try another version
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )
        )}
        {isBusy && <p className="text-[11px] text-teal-600">Thinking…</p>}
        {error && <p className="text-[11px] text-red-600">{error}</p>}
      </div>

      <div className="border-t border-teal-100 p-3 space-y-2 shrink-0 bg-teal-50/40">
        {needsTarget && applyTargets.length > 0 && (
          <label className="flex items-center gap-2 text-[11px] text-gray-500">
            Add new bullets to:
            <select
              value={targetValue}
              onChange={(e) => setTargets((s) => ({ ...s, [section]: e.target.value }))}
              className="flex-1 border border-gray-200 rounded-lg px-2 py-1 text-[11px] bg-white"
            >
              {applyTargets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        )}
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
            className="flex-1 resize-none min-h-[64px] max-h-44 overflow-y-auto border border-gray-200 rounded-lg px-3 py-2 text-xs leading-relaxed bg-white focus:outline-none focus:ring-1 focus:ring-teal-300"
          />
          <button
            type="button"
            onClick={() => void sendChat()}
            disabled={isBusy || !input.trim() || outOfBudget}
            title={outOfBudget ? 'Daily free AI limit reached — resets midnight Pacific' : undefined}
            className="text-xs px-4 py-2.5 rounded-lg bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-40 shrink-0 self-stretch"
          >
            Send
          </button>
        </div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] text-gray-400">Enter to send · Shift + Enter for a new line</p>
          {tailoringRemaining !== undefined && (
            <p className={`text-[10px] ${outOfBudget ? 'text-red-500' : 'text-gray-400'}`}>
              {outOfBudget
                ? 'Daily free AI limit reached — resets midnight Pacific'
                : `${tailoringRemaining} AI action${tailoringRemaining === 1 ? '' : 's'} left today`}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
