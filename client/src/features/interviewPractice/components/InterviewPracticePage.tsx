import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ArrowLeft, CheckCircle2, Loader2, MessageSquareText, RotateCcw, Send } from 'lucide-react'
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
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
          <div className="min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to board
            </button>
            <h1 className="truncate text-xl font-semibold">
              {session ? `${session.application.company} interview practice` : 'Interview practice'}
            </h1>
            {session && (
              <p className="mt-1 truncate text-sm text-slate-500">{session.application.role}</p>
            )}
          </div>
          {session && (
            <button
              type="button"
              onClick={() => void restart()}
              disabled={loading || submitting}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              New questions
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-4 px-5 py-5 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <aside className="space-y-3">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold uppercase text-slate-500">Progress</p>
            <p className="mt-2 text-2xl font-semibold">{answeredCount}/{questions.length}</p>
            <p className="mt-1 text-xs text-slate-500">questions answered</p>
          </div>

          {session && (
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold uppercase text-slate-500">Focus areas</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {session.focusAreas.map((area) => (
                  <span
                    key={area}
                    className="rounded-full bg-cyan-50 px-2.5 py-1 text-xs font-medium text-cyan-800"
                  >
                    {area}
                  </span>
                ))}
              </div>
            </div>
          )}

          {questions.length > 0 && (
            <nav className="rounded-lg border border-slate-200 bg-white p-2">
              {questions.map((question, index) => (
                <button
                  key={question.id}
                  type="button"
                  onClick={() => setActiveIndex(index)}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-xs transition-colors ${
                    index === activeIndex
                      ? 'bg-slate-900 font-semibold text-white'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span>Question {index + 1}</span>
                  {answers[question.id]?.trim() && <CheckCircle2 className="h-3.5 w-3.5" />}
                </button>
              ))}
            </nav>
          )}
        </aside>

        <section className="min-w-0">
          {loading ? (
            <Panel>
              <div className="flex min-h-80 items-center justify-center text-sm text-slate-500">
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
              <div className="mt-5 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveIndex((index) => Math.max(index - 1, 0))}
                    disabled={activeIndex === 0}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveIndex((index) => Math.min(index + 1, questions.length - 1))
                    }
                    disabled={activeIndex === questions.length - 1}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSubmit()}
                  disabled={!canSubmit || submitting}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-700 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-50"
                >
                  {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  {submitting ? 'Evaluating...' : 'Finish session'}
                </button>
              </div>
              {error && <p className="mt-3 text-xs text-red-600">{error}</p>}
              {!canSubmit && (
                <p className="mt-3 text-xs text-slate-500">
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
    <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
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
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-600">
          {question.type.replace('_', ' ')}
        </span>
        <span className="text-xs text-slate-500">
          {index + 1} of {total}
        </span>
      </div>
      <h2 className="mt-4 text-lg font-semibold leading-7">{question.question}</h2>
      <p className="mt-3 text-sm text-slate-600">{question.whyAsked}</p>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="text-xs font-semibold uppercase text-slate-500">Suggested structure</p>
          <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
            {question.suggestedStructure.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="text-xs font-semibold uppercase text-slate-500">Signals to show</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {question.skillSignals.map((signal) => (
              <span key={signal} className="rounded-full bg-white px-2 py-1 text-xs text-slate-600">
                {signal}
              </span>
            ))}
          </div>
        </div>
      </div>

      <label className="mt-5 block">
        <span className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800">
          <MessageSquareText className="h-4 w-4" />
          Your answer
        </span>
        <textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          rows={10}
          className="w-full resize-y rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100"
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
            <p className="text-xs font-semibold uppercase text-slate-500">Session feedback</p>
            <h2 className="mt-2 text-2xl font-semibold">{feedback.overallScore.toFixed(1)}/5</h2>
            <p className="mt-2 text-sm text-slate-600">{feedback.summary}</p>
          </div>
          <button
            type="button"
            onClick={onRestart}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Practice again
          </button>
        </div>
      </Panel>

      <div className="grid gap-4 md:grid-cols-3">
        <FeedbackList title="Strengths" items={feedback.strengths} />
        <FeedbackList title="Improve next" items={feedback.improvements} />
        <FeedbackList title="Practice plan" items={feedback.nextPracticePlan} />
      </div>

      <Panel>
        <h3 className="text-sm font-semibold">Question by question</h3>
        <div className="mt-4 space-y-4">
          {feedback.questionFeedback.map((item) => (
            <div key={item.questionId} className="border-t border-slate-100 pt-4 first:border-t-0 first:pt-0">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-semibold text-slate-900">
                  {questionById.get(item.questionId)?.question ?? `Question ${item.questionId}`}
                </p>
                <span className="shrink-0 rounded-full bg-cyan-50 px-2.5 py-1 text-xs font-semibold text-cyan-800">
                  {item.score}/5
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-600">{item.feedback}</p>
              <p className="mt-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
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
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="mt-3 space-y-2 text-sm text-slate-600">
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
      <p className="max-w-md text-sm text-red-600">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
      >
        Try again
      </button>
    </div>
  )
}
