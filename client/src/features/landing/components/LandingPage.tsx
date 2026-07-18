import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import {
  ArrowRight,
  BarChart3,
  BriefcaseBusiness,
  CalendarDays,
  Clock3,
  FolderOpen,
  Inbox,
  MoonStar,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
} from 'lucide-react'
import { ThemeToggle } from '@/components/ui/theme-toggle'

gsap.registerPlugin(ScrollTrigger)

// Marketing landing page at "/". Scroll-cinematic on desktop (pinned, scrub-
// linked scenes); calm static sections on mobile or with reduced motion — the
// DOM's resting state IS the final state of every animation, so the page is
// fully readable with no JS-driven motion at all.
export function LandingPage({ isAuthed }: { isAuthed: boolean }) {
  const rootRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const mm = gsap.matchMedia(rootRef)

    // Full cinematic treatment: desktop + motion allowed.
    mm.add('(min-width: 1024px) and (prefers-reduced-motion: no-preference)', () => {
      // Hero entrance (time-based, not scroll-linked)
      gsap.from('[data-hero-copy] > *', {
        y: 24,
        opacity: 0,
        duration: 0.7,
        stagger: 0.09,
        ease: 'power3.out',
      })
      gsap.from('[data-hero-board]', {
        y: 40,
        opacity: 0,
        duration: 0.9,
        delay: 0.25,
        ease: 'power3.out',
      })

      // Scene 1 — Track: a card travels from the Applied column to Interview.
      gsap
        .timeline({
          scrollTrigger: { trigger: '[data-scene-track]', start: 'top top', end: '+=120%', scrub: 0.6, pin: true },
        })
        .from('[data-track-copy]', { y: 40, opacity: 0, duration: 0.3 })
        .fromTo(
          '[data-track-card]',
          { x: 0, y: 0, rotate: 0 },
          { x: () => cardTravelX(), y: 6, rotate: 2, duration: 0.5, ease: 'power1.inOut' },
          0.25
        )
        .from('[data-track-badge]', { scale: 0.4, opacity: 0, duration: 0.2, ease: 'back.out(2)' }, 0.8)

      // Scene 2 — Scan: an email slides in, then its suggestion becomes a card.
      gsap
        .timeline({
          scrollTrigger: { trigger: '[data-scene-scan]', start: 'top top', end: '+=120%', scrub: 0.6, pin: true },
        })
        .from('[data-scan-copy]', { y: 40, opacity: 0, duration: 0.3 })
        .from('[data-scan-email]', { x: -60, opacity: 0, duration: 0.35 }, 0.2)
        .from('[data-scan-suggestion]', { y: 16, opacity: 0, duration: 0.25 }, 0.55)
        .from('[data-scan-card]', { scale: 0.7, opacity: 0, duration: 0.3, ease: 'back.out(1.6)' }, 0.8)

      // Scene 3 — Score: the match score counts up and the ring fills.
      const counter = { value: 0 }
      gsap
        .timeline({
          scrollTrigger: { trigger: '[data-scene-score]', start: 'top top', end: '+=120%', scrub: 0.6, pin: true },
        })
        .from('[data-score-copy]', { y: 40, opacity: 0, duration: 0.25 })
        .fromTo(
          '[data-score-ring]',
          { strokeDashoffset: RING_CIRCUMFERENCE },
          { strokeDashoffset: RING_CIRCUMFERENCE * (1 - 0.86), duration: 0.6, ease: 'none' },
          0.25
        )
        .to(
          counter,
          {
            value: 86,
            duration: 0.6,
            ease: 'none',
            onUpdate() {
              const el = rootRef.current?.querySelector('[data-score-number]')
              if (el) el.textContent = String(Math.round(counter.value))
            },
          },
          0.25
        )
        .from('[data-score-chip]', { y: 14, opacity: 0, stagger: 0.06, duration: 0.2 }, 0.6)

      // Non-pinned sections: gentle reveal on enter.
      for (const section of ['[data-scene-calendar]', '[data-scene-analytics]', '[data-feature-grid]']) {
        gsap.from(`${section} [data-reveal]`, {
          scrollTrigger: { trigger: section, start: 'top 72%' },
          y: 28,
          opacity: 0,
          duration: 0.7,
          stagger: 0.08,
          ease: 'power3.out',
        })
      }
      gsap.from('[data-analytics-bar]', {
        scrollTrigger: { trigger: '[data-scene-analytics]', start: 'top 65%' },
        scaleX: 0,
        transformOrigin: 'left center',
        duration: 0.8,
        stagger: 0.08,
        ease: 'power3.out',
      })
    })

    // Mobile with motion allowed: light fade-ups only, nothing pinned.
    mm.add('(max-width: 1023px) and (prefers-reduced-motion: no-preference)', () => {
      gsap.utils.toArray<HTMLElement>('[data-reveal], [data-track-copy], [data-scan-copy], [data-score-copy]').forEach((el) => {
        gsap.from(el, {
          scrollTrigger: { trigger: el, start: 'top 85%' },
          y: 20,
          opacity: 0,
          duration: 0.6,
          ease: 'power2.out',
        })
      })
    })

    // Measures how far the Track card must travel to sit in the second column.
    function cardTravelX() {
      const from = rootRef.current?.querySelector('[data-track-col-from]')
      const to = rootRef.current?.querySelector('[data-track-col-to]')
      if (!from || !to) return 0
      return to.getBoundingClientRect().left - from.getBoundingClientRect().left
    }

    return () => mm.revert()
  }, [])

  const primaryCta = isAuthed
    ? { to: '/app', label: 'Open your board' }
    : { to: '/signup', label: 'Start tracking — it’s free' }

  return (
    <div ref={rootRef} className="bg-background text-foreground">
      {/* ── Nav ─────────────────────────────────────────────── */}
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <BriefcaseBusiness className="h-4 w-4" />
            </span>
            <span className="text-sm font-bold tracking-tight">InternshipTracker</span>
          </div>
          <nav className="flex items-center gap-2">
            <ThemeToggle />
            {isAuthed ? (
              <Link
                to="/app"
                className="rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
              >
                Open app
              </Link>
            ) : (
              <>
                {/* Redundant on phones — the hero carries its own Sign in. */}
                <Link
                  to="/login"
                  className="hidden rounded-lg px-3.5 py-2 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground sm:inline-flex"
                >
                  Sign in
                </Link>
                <Link
                  to="/signup"
                  className="rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  Get started
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      {/* ── Hero ────────────────────────────────────────────── */}
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-20 pt-16 lg:grid-cols-[1.05fr_0.95fr] lg:pb-28 lg:pt-24">
        <div data-hero-copy>
          <p className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-[11px] font-semibold text-muted-foreground">
            <Sparkles className="h-3 w-3 text-brand-accent" />
            Built by students, for internship season
          </p>
          <h1 className="text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl">
            Every internship application.
            <br />
            <span className="text-primary">One calm board.</span>
          </h1>
          <p className="mt-4 max-w-md text-base leading-7 text-muted-foreground">
            Track every application on a kanban board, let Gmail scanning file the replies, tailor
            your resume with AI, and schedule interviews without the clashes.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link
              to={primaryCta.to}
              className="inline-flex items-center gap-2 rounded-xl bg-brand-accent px-5 py-3 text-sm font-semibold text-brand-accent-foreground transition-colors hover:bg-brand-accent/90"
            >
              {primaryCta.label}
              <ArrowRight className="h-4 w-4" />
            </Link>
            {!isAuthed && (
              <Link
                to="/login"
                className="rounded-xl border border-border bg-card px-5 py-3 text-sm font-medium text-foreground hover:bg-accent"
              >
                Sign in
              </Link>
            )}
          </div>
        </div>

        <div data-hero-board className="select-none">
          <MiniBoard />
        </div>
      </section>

      {/* ── Scene 1: Track ──────────────────────────────────── */}
      <section data-scene-track className="border-t border-border bg-card/50">
        <div className="mx-auto flex min-h-screen max-w-6xl flex-col justify-center gap-10 px-5 py-20">
          <div data-track-copy className="max-w-xl">
            <SceneTag icon={<BriefcaseBusiness className="h-3.5 w-3.5" />} label="Track" />
            <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
              Drag cards, not spreadsheets.
            </h2>
            <p className="mt-3 text-base leading-7 text-muted-foreground">
              Seven stages from Wishlist to Offer. Move a card and deadlines, calendar events and
              analytics follow along — no cell formulas harmed.
            </p>
          </div>
          <TrackScene />
        </div>
      </section>

      {/* ── Scene 2: Scan ───────────────────────────────────── */}
      <section data-scene-scan className="border-t border-border">
        <div className="mx-auto flex min-h-screen max-w-6xl flex-col justify-center gap-10 px-5 py-20">
          <div data-scan-copy className="max-w-xl">
            <SceneTag icon={<Inbox className="h-3.5 w-3.5" />} label="Scan" />
            <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
              Your inbox, already sorted.
            </h2>
            <p className="mt-3 text-base leading-7 text-muted-foreground">
              Connect Gmail and the app reads your internship replies — acceptances, interview
              invites, OAs, rejections — then suggests the right column for each card.
            </p>
          </div>
          <ScanScene />
        </div>
      </section>

      {/* ── Scene 3: Score ──────────────────────────────────── */}
      <section data-scene-score className="border-t border-border bg-card/50">
        <div className="mx-auto flex min-h-screen max-w-6xl flex-col justify-center gap-10 px-5 py-20">
          <div data-score-copy className="max-w-xl">
            <SceneTag icon={<Sparkles className="h-3.5 w-3.5" />} label="Tailor" />
            <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
              A resume score for every job.
            </h2>
            <p className="mt-3 text-base leading-7 text-muted-foreground">
              Paste the job description and the AI builder scores your resume against it —
              requirement by requirement — then helps you close the gaps.
            </p>
          </div>
          <ScoreScene />
        </div>
      </section>

      {/* ── Calendar ────────────────────────────────────────── */}
      <section data-scene-calendar className="border-t border-border">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-24 lg:grid-cols-2">
          <div data-reveal className="max-w-xl">
            <SceneTag icon={<CalendarDays className="h-3.5 w-3.5" />} label="Schedule" />
            <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
              Interviews without the clashes.
            </h2>
            <p className="mt-3 text-base leading-7 text-muted-foreground">
              Deadlines and interviews land on an in-app calendar, sync to Google Calendar, and new
              interview times are checked against your real availability before you commit.
            </p>
            <p className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
              <ShieldCheck className="h-4 w-4 shrink-0 text-status-offer" />
              Minimal Google scopes — the app can never read your personal events.
            </p>
          </div>
          <div data-reveal>
            <CalendarScene />
          </div>
        </div>
      </section>

      {/* ── Analytics ───────────────────────────────────────── */}
      <section data-scene-analytics className="border-t border-border bg-card/50">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-24 lg:grid-cols-2">
          <div data-reveal className="order-2 lg:order-1">
            <AnalyticsScene />
          </div>
          <div data-reveal className="order-1 max-w-xl lg:order-2">
            <SceneTag icon={<BarChart3 className="h-3.5 w-3.5" />} label="Learn" />
            <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
              Know what’s working.
            </h2>
            <p className="mt-3 text-base leading-7 text-muted-foreground">
              Pipeline funnels, status breakdowns, role-by-role performance and an activity heatmap
              — so your next application is smarter than your last.
            </p>
          </div>
        </div>
      </section>

      {/* ── Feature grid ────────────────────────────────────── */}
      <section data-feature-grid className="border-t border-border">
        <div className="mx-auto max-w-6xl px-5 py-24">
          <h2 data-reveal className="text-center text-3xl font-bold tracking-tight sm:text-4xl">
            And everything around it.
          </h2>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <FeatureTile
              icon={<FolderOpen className="h-4 w-4" />}
              title="Documents per application"
              body="Keep the exact resume and cover letter you sent, attached to the card."
            />
            <FeatureTile
              icon={<Clock3 className="h-4 w-4" />}
              title="Deadlines that follow you"
              body="OA and application deadlines appear on the calendar automatically."
            />
            <FeatureTile
              icon={<MoonStar className="h-4 w-4" />}
              title="Light & dark"
              body="A warm cream theme by day, a soft coffee-dark theme by night."
            />
            <FeatureTile
              icon={<ShieldCheck className="h-4 w-4" />}
              title="Privacy-first Google"
              body="Scoped access only: the app sees internship mail patterns, never your life."
            />
          </div>
        </div>
      </section>

      {/* ── Final CTA ───────────────────────────────────────── */}
      <section className="border-t border-border bg-primary">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-6 px-5 py-20 text-center">
          <h2 className="max-w-2xl text-3xl font-bold tracking-tight text-primary-foreground sm:text-4xl">
            Internship season is chaotic enough.
          </h2>
          <p className="max-w-xl text-base text-primary-foreground/80">
            Give every application a home — and walk into interviews with the calm of someone who
            knows exactly where everything stands.
          </p>
          <Link
            to={primaryCta.to}
            className="inline-flex items-center gap-2 rounded-xl bg-card px-6 py-3.5 text-sm font-semibold text-foreground transition-transform hover:scale-[1.02]"
          >
            {primaryCta.label}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-5 py-8 text-xs text-muted-foreground sm:flex-row">
          <span className="flex items-center gap-1.5">
            <span className="flex h-5 w-5 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <BriefcaseBusiness className="h-3 w-3" />
            </span>
            InternshipTracker — a HEAP project
          </span>
          <span>Made with care (and many applications) in Singapore.</span>
        </div>
      </footer>
    </div>
  )
}

/* ── Scene building blocks (all token-styled mock UI) ─────── */

const RING_CIRCUMFERENCE = 2 * Math.PI * 52

function SceneTag({ icon, label }: { icon: React.ReactNode; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-primary">
      {icon}
      {label}
    </span>
  )
}

type LandingStatus = 'wishlist' | 'applied' | 'oa' | 'interview' | 'offer'

// Full literal class strings so Tailwind's static scanner generates them.
const STATUS_BADGE_CLASSES: Record<LandingStatus, string> = {
  wishlist: 'bg-status-wishlist-badge text-status-wishlist',
  applied: 'bg-status-applied-badge text-status-applied',
  oa: 'bg-status-oa-badge text-status-oa',
  interview: 'bg-status-interview-badge text-status-interview',
  offer: 'bg-status-offer-badge text-status-offer',
}

const STATUS_HEADER_CLASSES: Record<LandingStatus, string> = {
  wishlist: 'bg-status-wishlist-soft text-status-wishlist',
  applied: 'bg-status-applied-soft text-status-applied',
  oa: 'bg-status-oa-soft text-status-oa',
  interview: 'bg-status-interview-soft text-status-interview',
  offer: 'bg-status-offer-soft text-status-offer',
}

function MiniCard({
  company,
  role,
  status,
  attr,
}: {
  company: string
  role: string
  status?: LandingStatus
  attr?: Record<string, string>
}) {
  return (
    <div
      {...attr}
      className="rounded-xl border border-border bg-card p-3 shadow-sm"
    >
      <p className="truncate text-xs font-semibold text-foreground">{role}</p>
      <p className="truncate text-[11px] text-muted-foreground">{company}</p>
      {status && (
        <span
          className={`mt-2 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_BADGE_CLASSES[status]}`}
        >
          {status.charAt(0).toUpperCase() + status.slice(1)}
        </span>
      )}
    </div>
  )
}

function MiniColumn({
  label,
  status,
  children,
  attr,
}: {
  label: string
  status: LandingStatus
  children?: React.ReactNode
  attr?: Record<string, string>
}) {
  return (
    <div {...attr} className="flex min-h-40 w-full flex-col gap-2">
      <div className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${STATUS_HEADER_CLASSES[status]}`}>
        {label}
      </div>
      <div className="flex flex-1 flex-col gap-2 rounded-lg border border-border bg-muted/40 dark:bg-muted p-2">
        {children}
      </div>
    </div>
  )
}

function MiniBoard() {
  return (
    <div className="grid grid-cols-2 gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm sm:grid-cols-3">
      <MiniColumn label="Applied" status="applied">
        <MiniCard company="Shopee" role="Frontend Intern" />
        <MiniCard company="DBS Bank" role="Data Intern" />
      </MiniColumn>
      <MiniColumn label="Interview" status="interview">
        <MiniCard company="TikTok" role="Data Science Intern" />
      </MiniColumn>
      {/* Third column would squeeze the cards to ellipses on a phone. */}
      <div className="hidden sm:contents">
        <MiniColumn label="Offer" status="offer">
          <MiniCard company="Stripe" role="SWE Intern" />
        </MiniColumn>
      </div>
    </div>
  )
}

function TrackScene() {
  return (
    <div className="relative mx-auto grid w-full max-w-3xl grid-cols-2 gap-4">
      <MiniColumn label="Applied" status="applied" attr={{ 'data-track-col-from': '' }}>
        <div data-track-card className="relative z-10">
          <MiniCard company="Grab" role="Backend Intern" />
        </div>
      </MiniColumn>
      <MiniColumn label="Interview" status="interview" attr={{ 'data-track-col-to': '' }}>
        {/* Reserves the slot the travelling card lands in, so the badge below
            it stays visible instead of being covered. */}
        <div className="invisible" aria-hidden>
          <MiniCard company="Grab" role="Backend Intern" />
        </div>
        <span
          data-track-badge
          className="inline-flex w-fit items-center gap-1 rounded-full bg-status-interview-badge px-2.5 py-1 text-[11px] font-semibold text-status-interview"
        >
          <CalendarDays className="h-3 w-3" />
          Interview scheduled
        </span>
      </MiniColumn>
    </div>
  )
}

function ScanScene() {
  return (
    <div className="mx-auto grid w-full max-w-3xl items-center gap-4 sm:grid-cols-[1.2fr_auto_1fr]">
      <div data-scan-email className="rounded-2xl border border-border bg-card p-4 shadow-sm">
        <p className="text-[11px] font-semibold text-muted-foreground">TikTok Recruiting</p>
        <p className="mt-1 text-sm font-semibold text-foreground">
          Interview invitation — Data Science Intern
        </p>
        <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">
          Hi Mas, thanks for applying! We’d love to invite you to a 45-minute interview next week…
        </p>
        <div
          data-scan-suggestion
          className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-primary/25 bg-primary/[0.07] px-3 py-2 text-xs"
        >
          <span className="text-foreground">Move TikTok to Interview?</span>
          <span className="rounded-md bg-primary px-2 py-1 text-[11px] font-semibold text-primary-foreground">
            Move card
          </span>
        </div>
      </div>
      <ArrowRight className="mx-auto hidden h-5 w-5 text-muted-foreground/70 sm:block" />
      <div data-scan-card>
        <MiniCard company="TikTok" role="Data Science Intern" status="interview" />
      </div>
    </div>
  )
}

function ScoreScene() {
  const chips: { label: string; tone: 'met' | 'weak' | 'missing' }[] = [
    { label: 'React', tone: 'met' },
    { label: 'TypeScript', tone: 'met' },
    { label: 'SQL', tone: 'met' },
    { label: 'Docker', tone: 'weak' },
    { label: 'Go', tone: 'missing' },
  ]
  const toneClass = {
    met: 'bg-status-offer-soft text-status-offer border-status-offer-badge',
    weak: 'bg-status-oa-soft text-status-oa border-status-oa-badge',
    missing: 'bg-destructive/10 text-destructive border-destructive/30',
  }
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-8 sm:flex-row sm:justify-center sm:gap-14">
      <div className="relative h-36 w-36 shrink-0">
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
          <circle cx="60" cy="60" r="52" fill="none" stroke="var(--muted)" strokeWidth="10" />
          <circle
            data-score-ring
            cx="60"
            cy="60"
            r="52"
            fill="none"
            stroke="var(--primary)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={RING_CIRCUMFERENCE * (1 - 0.86)}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-bold text-foreground">
            <span data-score-number>86</span>%
          </span>
          <span className="text-[11px] font-medium text-muted-foreground">match</span>
        </div>
      </div>
      <div className="flex max-w-xs flex-wrap justify-center gap-2 sm:justify-start">
        {chips.map((chip) => (
          <span
            key={chip.label}
            data-score-chip
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${toneClass[chip.tone]}`}
          >
            {chip.label}
          </span>
        ))}
      </div>
    </div>
  )
}

function CalendarScene() {
  const days = Array.from({ length: 28 }, (_, i) => i + 1)
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <p className="mb-3 text-xs font-semibold text-foreground">July 2026</p>
      <div className="grid grid-cols-7 gap-1.5">
        {days.map((day) => (
          <div
            key={day}
            className={`flex aspect-square items-center justify-center rounded-lg text-[11px] ${
              day === 21
                ? 'bg-primary font-semibold text-primary-foreground'
                : 'text-muted-foreground hover:bg-accent'
            }`}
          >
            {day}
            {day === 24 && <span className="ml-0.5 h-1 w-1 rounded-full bg-status-interview" />}
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-start gap-1.5 rounded-lg border border-status-oa-badge bg-status-oa-soft px-3 py-2 text-xs text-status-oa">
        <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>Overlaps “Group project meeting” on your Google calendar — pick another slot?</span>
      </div>
    </div>
  )
}

function AnalyticsScene() {
  const bars: { label: string; width: string; cls: string }[] = [
    { label: 'Wishlist', width: '90%', cls: 'bg-status-wishlist' },
    { label: 'Applied', width: '75%', cls: 'bg-status-applied' },
    { label: 'OA', width: '48%', cls: 'bg-status-oa' },
    { label: 'Interview', width: '30%', cls: 'bg-status-interview' },
    { label: 'Offer', width: '14%', cls: 'bg-status-offer' },
  ]
  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
      <p className="mb-4 text-xs font-semibold text-foreground">Application pipeline</p>
      <div className="space-y-3">
        {bars.map((bar) => (
          <div key={bar.label} className="grid grid-cols-[5.5rem_1fr] items-center gap-3">
            <span className="text-xs font-medium text-muted-foreground">{bar.label}</span>
            <div className="h-7 overflow-hidden rounded-lg bg-muted">
              <div
                data-analytics-bar
                className={`h-full rounded-lg ${bar.cls}`}
                style={{ width: bar.width }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function FeatureTile({
  icon,
  title,
  body,
}: {
  icon: React.ReactNode
  title: string
  body: string
}) {
  return (
    <div data-reveal className="rounded-2xl border border-border bg-card p-5">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
        {icon}
      </span>
      <h3 className="mt-3 text-sm font-bold text-foreground">{title}</h3>
      <p className="mt-1.5 text-xs leading-5 text-muted-foreground">{body}</p>
    </div>
  )
}
