import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import {
  CalendarClock,
  CheckCircle2,
  FileText,
} from 'lucide-react'
import { BlurFade } from '@/components/ui/blur-fade'
import { MagicCard } from '@/components/ui/magic-card'
import { MorphingText } from '@/components/ui/morphing-text'
import { ProgressiveBlur } from '@/components/ui/progressive-blur'
import { ThemeSwitcher } from '@/components/theme/ThemeSwitcher'
import { AppLogo } from '@/components/AppLogo'
import mascotFull from '@/assets/mascot-full.webp'
import './auth.css'

interface Props {
  title: string
  subtitle: string
  children: ReactNode
  footer?: ReactNode
}

const pipeline = [
  {
    label: 'Applied',
    count: 4,
    accent: '#60a5fa',
    cards: [
      { company: 'Linear', role: 'Product Engineer Intern', meta: '2d ago' },
      { company: 'Vercel', role: 'Software Engineer Intern', meta: 'Today' },
    ],
  },
  {
    label: 'Interview',
    count: 2,
    accent: '#22d3ee',
    cards: [
      { company: 'Stripe', role: 'Software Engineer Intern', meta: 'Tue, 10:30' },
    ],
  },
  {
    label: 'Offer',
    count: 1,
    accent: '#fbbf24',
    cards: [
      { company: 'Notion', role: 'Product Intern', meta: 'Reviewing' },
    ],
  },
]

export function AuthShell({ title, subtitle, children, footer }: Props) {
  const reducedMotion = useReducedMotion()

  return (
    <main className="auth-page">
      <ThemeSwitcher className="auth-theme-switcher" showLabel />

      <section className="auth-layout">
        <div className="auth-preview">
          <div className="auth-ambient-orb auth-ambient-orb-one" aria-hidden="true" />
          <div className="auth-ambient-orb auth-ambient-orb-two" aria-hidden="true" />
          <BlurFade delay={0.05} direction="right">
            <Brand />
          </BlurFade>

          <div className="auth-preview-copy">
            <BlurFade delay={0.12} direction="right">
              <div className="auth-kicker">
                Your application command center
              </div>
              <h2>
                Make your internship search
                <MorphingText
                  words={[
                    'clear and organized.',
                    'ready for interviews.',
                    'tailored to every role.',
                    'always moving forward.',
                  ]}
                  className="auth-headline-accent"
                />
              </h2>
              <p>
                Keep roles, tailored resumes, interviews, and follow-ups
                connected in one calm workspace.
              </p>
            </BlurFade>

            <BlurFade delay={0.22} direction="up">
              <div className="auth-board-stage">
                <motion.span
                  className="auth-floating-chip auth-floating-chip-left"
                  aria-hidden="true"
                  animate={reducedMotion ? undefined : { y: [0, -7, 0], rotate: [-2, 0, -2] }}
                  transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
                >
                  <CheckCircle2 size={13} />
                  Resume matched
                </motion.span>
                <motion.span
                  className="auth-floating-chip auth-floating-chip-right"
                  aria-hidden="true"
                  animate={reducedMotion ? undefined : { y: [0, 8, 0], rotate: [2, 0, 2] }}
                  transition={{ duration: 5.2, repeat: Infinity, ease: 'easeInOut' }}
                >
                  <CalendarClock size={13} />
                  Interview Tuesday
                </motion.span>
                <motion.div
                  className="auth-board-shell"
                  aria-label="Product preview"
                  animate={reducedMotion ? undefined : { y: [0, -8, 0], rotateX: [0, 1.2, 0] }}
                  whileHover={reducedMotion ? undefined : { scale: 1.015, rotateX: 0, rotateY: -1.5 }}
                  transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
                >
                  <div className="auth-board-header">
                    <div>
                      <span>My applications</span>
                      <strong>Spring internship search</strong>
                    </div>
                    <span className="auth-live-badge">
                      <i aria-hidden="true" />
                      7 active
                    </span>
                  </div>
                  <div className="auth-mini-board">
                    {pipeline.map((stage) => (
                      <div className="auth-mini-column" key={stage.label}>
                        <div className="auth-mini-column-header">
                          <span
                            className="auth-stage-dot"
                            style={{ backgroundColor: stage.accent }}
                          />
                          <strong>{stage.label}</strong>
                          <span>{stage.count}</span>
                        </div>
                        {stage.cards.map((card) => (
                          <article className="auth-mini-card" key={card.company}>
                            <div className="auth-mini-card-title">
                              <span>{card.company.slice(0, 1)}</span>
                              <div>
                                <strong>{card.company}</strong>
                                <p>{card.role}</p>
                              </div>
                            </div>
                            <div className="auth-mini-card-meta">
                              {stage.label === 'Interview' ? (
                                <CalendarClock size={11} aria-hidden="true" />
                              ) : stage.label === 'Offer' ? (
                                <CheckCircle2 size={11} aria-hidden="true" />
                              ) : (
                                <FileText size={11} aria-hidden="true" />
                              )}
                              {card.meta}
                            </div>
                          </article>
                        ))}
                      </div>
                    ))}
                  </div>
                  <ProgressiveBlur
                    height={42}
                    blur={8}
                    className="auth-board-blur"
                  />
                </motion.div>
              </div>
            </BlurFade>
          </div>

          <BlurFade delay={0.3} direction="right">
            <p className="auth-preview-note">
              Built for the messy middle between applying and getting the offer.
            </p>
          </BlurFade>

          <BlurFade delay={0.4} direction="up" className="auth-mascot-wrap">
            <motion.img
              src={mascotFull}
              alt=""
              aria-hidden="true"
              className="auth-mascot"
              animate={reducedMotion ? undefined : {
                y: [0, -14, 0],
                rotate: [-2, 2, -2],
              }}
              transition={{ duration: 5.5, repeat: Infinity, ease: 'easeInOut' }}
            />
          </BlurFade>
        </div>

        <div className="auth-form-area">
          <div className="auth-mobile-brand">
            <Brand />
          </div>
          <BlurFade delay={0.12} direction="up" className="auth-card-wrap">
            <MagicCard
              className="auth-magic-card"
              gradientSize={240}
              gradientColor="#8b5cf6"
              gradientOpacity={0.1}
              gradientFrom="#c4b5fd"
              gradientTo="#5b21b6"
            >
              <div className="auth-card">
                <header className="auth-card-header">
                  <span className="auth-card-kicker">InternshipTracker</span>
                  <h1>{title}</h1>
                  <p>{subtitle}</p>
                </header>
                {children}
                {footer && <footer className="auth-footer">{footer}</footer>}
              </div>
            </MagicCard>
          </BlurFade>
        </div>
      </section>
    </main>
  )
}

function Brand() {
  return (
    <div className="auth-brand">
      <AppLogo size={29} className="auth-product-logo" />
      <span>InternshipTracker</span>
    </div>
  )
}
