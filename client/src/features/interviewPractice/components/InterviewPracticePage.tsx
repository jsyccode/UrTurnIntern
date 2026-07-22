import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { CheckCircle2, Loader2, MessageSquareText, RotateCcw, Send } from 'lucide-react'
import {
  createInterviewPracticeSession,
  evaluateInterviewPracticeSession,
} from '../api'
import type {
  InterviewPracticeAnswer,
  InterviewPracticeFeedback,
  InterviewPracticeSession,
  InterviewQuestion,
} from '../types'
import { Button } from '@/components/ui/button'
import { ThemeSwitcher } from '@/components/theme/ThemeSwitcher'
import { AppLogo } from '@/components/AppLogo'

type Props = {
  accessToken: string
  applicationId: string
  onBack: () => void
}

export function InterviewPracticePage({ accessToken, applicationId, onBack }: Props) {
  const [session, setSession] = useState<InterviewPracticeSession | null>(null)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [activeIndex, setActiveIndex] = useState(0)
  const [feedback, setFeedback] = useState<InterviewPracticeFeedback | null>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    async function loadSession() {
      try {
        setLoading(true)
        setError(null)
        const nextSession = await createInterviewPracticeSession(applicationId, accessToken)
        if (!active) return
        setSession(nextSession)
        setAnswers({})
        setFeedback(null)
        setActiveIndex(0)
      } catch (err) {
        if (!active) return
        setError(err instanceof Error ? err.message : 'Failed to start practice session')
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadSession()

    return () => {
      active = false
    }
  }, [accessToken, applicationId])

  const questions = session?.questions ?? []
  const activeQuestion = questions[activeIndex] ?? null
  const answeredCount = questions.filter((question) => answers[question.id]?.trim()).length
  const canSubmit = questions.length > 0 && answeredCount === questions.length

  const submittedAnswers = useMemo<InterviewPracticeAnswer[]>(() => {
    return questions.map((question) => ({
      questionId: question.id,
      question: question.question,
      answer: answers[question.id]?.trim() ?? '',
    }))
  }, [answers, questions])

  async function handleSubmit() {
    if (!session || !canSubmit) return

    try {
      setSubmitting(true)
      setError(null)
      const result = await evaluateInterviewPracticeSession(
        session.application.id,
        submittedAnswers,
        accessToken
      )
      setFeedback(result)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to evaluate practice session')
    } finally {
      setSubmitting(false)
    }
  }

  async function restart() {
    setLoading(true)
    setError(null)
    try {
      const nextSession = await createInterviewPracticeSession(applicationId, accessToken)
      setSession(nextSession)
      setAnswers({})
      setFeedback(null)
      setActiveIndex(0)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restart practice session')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen app-page">
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-app-border bg-app-panel/90 px-5 backdrop-blur-xl">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            onClick={onBack}
            className="h-auto w-auto shrink-0 rounded-lg border border-app-border px-3 py-1.5 text-xs font-medium text-app-muted transition-colors hover:bg-app-bg hover:text-app-ink"
          >
            ← Back
          </Button>
          <AppLogo size={28} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight text-app-ink">
              {session ? `${session.application.company} interview practice` : 'Interview practice'}
            </p>
            {session && (
              <p className="truncate text-[11px] text-app-muted">{session.application.role}</p>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {session && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => void restart()}
              disabled={loading || submitting}
              className="h-auto w-auto inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-app-panel px-3 py-1.5 text-xs font-semibold text-app-body hover:bg-app-bg disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              New questions
            </Button>
          )}
          <ThemeSwitcher />
        </div>
      </div>

      <main className="mx-auto grid max-w-6xl gap-4 px-5 py-5 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <aside className="space-y-3">
          <div className="rounded-2xl border border-app-border bg-app-panel p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-app-muted">Progress</p>
            <p className="mt-2 text-2xl font-semibold text-app-ink">{answeredCount}/{questions.length}</p>
            <p className="mt-1 text-xs text-app-muted">questions answered</p>
          </div>

          {session && (
            <div className="rounded-2xl border border-app-border bg-app-panel p-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-app-muted">Focus areas</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {session.focusAreas.map((area) => (
                  <span
                    key={area}
                    className="rounded-full border border-app-accent-strong/20 bg-app-accent-soft px-2.5 py-1 text-xs font-medium text-app-accent-strong"
                  >
                    {area}
                  </span>
                ))}
              </div>
            </div>
          )}

          {questions.length > 0 && (
            <nav className="rounded-2xl border border-app-border bg-app-panel p-2 shadow-sm">
              {questions.map((question, index) => (
                <Button
                  key={question.id}
                  type="button"
                  variant="ghost"
                  onClick={() => setActiveIndex(index)}
                  className={`h-auto w-full justify-between gap-2 rounded-md px-3 py-2 text-left text-xs font-normal transition-colors ${
                    index === activeIndex
                      ? 'bg-app-accent font-semibold text-white hover:bg-app-accent'
                      : 'text-app-body hover:bg-app-bg hover:text-app-ink'
                  }`}
                >
                  <span>Question {index + 1}</span>
                  {answers[question.id]?.trim() && <CheckCircle2 className="h-3.5 w-3.5" />}
                </Button>
              ))}
            </nav>
          )}
        </aside>

        <section className="min-w-0">
          {loading ? (
            <Panel>
              <div className="flex min-h-80 items-center justify-center text-sm text-app-muted">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Generating tailored interview questions...
              </div>
            </Panel>
          ) : error && !session ? (
            <Panel>
              <ErrorState message={error} onRetry={() => void restart()} />
            </Panel>
          ) : feedback && session ? (
            <FeedbackView
              feedback={feedback}
              questions={questions}
              onRestart={() => void restart()}
            />
          ) : activeQuestion ? (
            <Panel>
              <QuestionView
                question={activeQuestion}
                index={activeIndex}
                total={questions.length}
                value={answers[activeQuestion.id] ?? ''}
                onChange={(value) =>
                  setAnswers((prev) => ({ ...prev, [activeQuestion.id]: value }))
                }
              />
              <div className="mt-5 flex flex-col gap-3 border-t border-app-border pt-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setActiveIndex((index) => Math.max(index - 1, 0))}
                    disabled={activeIndex === 0}
                    className="h-auto w-auto rounded-lg border border-app-border px-3 py-2 text-xs font-semibold text-app-body hover:bg-app-bg disabled:opacity-40"
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() =>
                      setActiveIndex((index) => Math.min(index + 1, questions.length - 1))
                    }
                    disabled={activeIndex === questions.length - 1}
                    className="h-auto w-auto rounded-lg border border-app-border px-3 py-2 text-xs font-semibold text-app-body hover:bg-app-bg disabled:opacity-40"
                  >
                    Next
                  </Button>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => void handleSubmit()}
                  disabled={!canSubmit || submitting}
                  className="h-auto w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-app-accent px-4 py-2 text-xs font-semibold text-white hover:bg-app-accent-strong disabled:opacity-50"
                >
                  {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  {submitting ? 'Evaluating...' : 'Finish session'}
                </Button>
              </div>
              {error && <p className="mt-3 text-xs text-app-danger">{error}</p>}
              {!canSubmit && (
                <p className="mt-3 text-xs text-app-muted">
                  Answer every question to unlock feedback and improvement suggestions.
                </p>
              )}
            </Panel>
          ) : (
            <Panel>
              <ErrorState message="No practice questions were generated." onRetry={() => void restart()} />
            </Panel>
          )}
        </section>
      </main>
    </div>
  )
}

function Panel({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-app-border bg-app-panel p-5 shadow-sm">
      {children}
    </div>
  )
}

function QuestionView({
  question,
  index,
  total,
  value,
  onChange,
}: {
  question: InterviewQuestion
  index: number
  total: number
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <span className="rounded-full bg-app-soft px-2.5 py-1 text-xs font-semibold capitalize text-app-body">
          {question.type.replace('_', ' ')}
        </span>
        <span className="text-xs text-app-muted">
          {index + 1} of {total}
        </span>
      </div>
      <h2 className="mt-4 text-lg font-semibold leading-7 text-app-ink">{question.question}</h2>
      <p className="mt-3 text-sm text-app-muted">{question.whyAsked}</p>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="rounded-lg border border-app-border bg-app-soft p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-app-muted">Suggested structure</p>
          <ul className="mt-2 space-y-1.5 text-sm text-app-body">
            {question.suggestedStructure.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border border-app-border bg-app-soft p-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-app-muted">Signals to show</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {question.skillSignals.map((signal) => (
              <span key={signal} className="rounded-full bg-app-panel px-2 py-1 text-xs text-app-body">
                {signal}
              </span>
            ))}
          </div>
        </div>
      </div>

      <label className="mt-5 block">
        <span className="mb-2 flex items-center gap-2 text-sm font-semibold text-app-ink">
          <MessageSquareText className="h-4 w-4" />
          Your answer
        </span>
        <textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          rows={10}
          className="w-full resize-y rounded-lg border border-app-border bg-app-input-bg px-3 py-2 text-sm text-app-ink outline-none transition placeholder:text-app-faint focus:border-app-accent focus:ring-2 focus:ring-app-accent/15"
          placeholder="Practice the answer you would say out loud..."
        />
      </label>
    </div>
  )
}

function FeedbackView({
  feedback,
  questions,
  onRestart,
}: {
  feedback: InterviewPracticeFeedback
  questions: InterviewQuestion[]
  onRestart: () => void
}) {
  const questionById = new Map(questions.map((question) => [question.id, question]))

  return (
    <div className="space-y-4">
      <Panel>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-app-muted">Session feedback</p>
            <h2 className="mt-2 text-2xl font-semibold text-app-ink">{feedback.overallScore.toFixed(1)}/5</h2>
            <p className="mt-2 text-sm text-app-body">{feedback.summary}</p>
          </div>
          <Button
            type="button"
            variant="ghost"
            onClick={onRestart}
            className="h-auto w-auto inline-flex items-center justify-center gap-2 rounded-lg border border-app-border px-3 py-2 text-xs font-semibold text-app-body hover:bg-app-bg"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Practice again
          </Button>
        </div>
      </Panel>

      <div className="grid gap-4 md:grid-cols-3">
        <FeedbackList title="Strengths" items={feedback.strengths} />
        <FeedbackList title="Improve next" items={feedback.improvements} />
        <FeedbackList title="Practice plan" items={feedback.nextPracticePlan} />
      </div>

      <Panel>
        <h3 className="text-sm font-semibold text-app-ink">Question by question</h3>
        <div className="mt-4 space-y-4">
          {feedback.questionFeedback.map((item) => (
            <div key={item.questionId} className="border-t border-app-border pt-4 first:border-t-0 first:pt-0">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-semibold text-app-ink">
                  {questionById.get(item.questionId)?.question ?? `Question ${item.questionId}`}
                </p>
                <span className="shrink-0 rounded-full border border-app-accent-strong/20 bg-app-accent-soft px-2.5 py-1 text-xs font-semibold text-app-accent-strong">
                  {item.score}/5
                </span>
              </div>
              <p className="mt-2 text-sm text-app-body">{item.feedback}</p>
              <p className="mt-2 rounded-lg bg-app-soft p-3 text-sm text-app-body">
                {item.strongerAnswer}
              </p>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  )
}

function FeedbackList({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="rounded-2xl border border-app-border bg-app-panel p-4 shadow-sm">
      <h3 className="text-sm font-semibold text-app-ink">{title}</h3>
      <ul className="mt-3 space-y-2 text-sm text-app-body">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  )
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex min-h-80 flex-col items-center justify-center text-center">
      <p className="max-w-md text-sm text-app-danger">{message}</p>
      <Button
        type="button"
        variant="ghost"
        onClick={onRetry}
        className="mt-4 h-auto w-auto rounded-lg border border-app-border px-3 py-2 text-xs font-semibold text-app-body hover:bg-app-bg"
      >
        Try again
      </Button>
    </div>
  )
}
