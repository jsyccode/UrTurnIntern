import './index.css'
import { useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { LoginPage } from '@/features/auth/components/LoginPage'
import { SignUpPage } from '@/features/auth/components/SignUpPage'
import { KanbanBoard } from '@/features/kanban/components/KanbanBoard'
import { AnalyticsDashboard } from '@/features/analytics/components/AnalyticsDashboard'
import { ResumeLibraryPage } from '@/features/resumes/components/ResumeLibraryPage'
import { ResumeDetailPage } from '@/features/resumes/components/ResumeDetailPage'
import { AIResumeBuilderPage } from '@/features/resumeBuilder/components/AIResumeBuilderPage'
import type { Application } from '@/features/applications/types'

type AuthView = 'login' | 'signup'
type MainView = 'board' | 'analytics' | 'resumes' | 'resumeDetail' | 'aiResumeBuilder'

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [loadingSession, setLoadingSession] = useState(true)
  const [sessionError, setSessionError] = useState<string | null>(null)
  const [view, setView] = useState<AuthView>('login')
  const [mainView, setMainView] = useState<MainView>('board')
  const [selectedResumeId, setSelectedResumeId] = useState<string | null>(null)
  const [analyticsApplications, setAnalyticsApplications] = useState<Application[]>([])

  useEffect(() => {
    let active = true

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return
        setSession(data.session)
        setLoadingSession(false)
      })
      .catch((error) => {
        if (!active) return
        setSessionError(error instanceof Error ? error.message : 'Failed to reach Supabase.')
        setLoadingSession(false)
      })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  async function handleLogout() {
    await supabase.auth.signOut()
  }

  if (loadingSession) {
    return (
      <div
        className="app-page flex min-h-screen items-center justify-center text-sm text-app-muted"
      >
        Loading…
      </div>
    )
  }

  if (sessionError) {
    return (
      <div className="app-page flex min-h-screen items-center justify-center text-sm text-red-500">
        Could not connect to Supabase: {sessionError}
      </div>
    )
  }

  if (!session) {
    return view === 'login' ? (
      <LoginPage onSwitchToSignUp={() => setView('signup')} />
    ) : (
      <SignUpPage onSwitchToLogin={() => setView('login')} />
    )
  }

  const activeSession = session

  function renderMainView(): { key: string; node: ReactNode } {
    if (mainView === 'analytics') {
      return {
        key: 'analytics',
        node: (
          <AnalyticsDashboard
            applications={analyticsApplications}
            userEmail={activeSession.user.email ?? ''}
            onBack={() => setMainView('board')}
            onOpenBoard={() => setMainView('board')}
            onOpenResumes={() => setMainView('resumes')}
            onLogout={handleLogout}
          />
        ),
      }
    }

    if (mainView === 'resumes') {
      return {
        key: 'resumes',
        node: (
          <ResumeLibraryPage
            accessToken={activeSession.access_token}
            onBack={() => setMainView('board')}
            onOpenAIBuilder={() => {
              setSelectedResumeId(null)
              setMainView('aiResumeBuilder')
            }}
            onOpenResume={(id) => {
              setSelectedResumeId(id)
              setMainView('resumeDetail')
            }}
            onOpenInBuilder={(id) => {
              setSelectedResumeId(id)
              setMainView('aiResumeBuilder')
            }}
          />
        ),
      }
    }

    if (mainView === 'resumeDetail' && selectedResumeId) {
      return {
        key: `resumeDetail-${selectedResumeId}`,
        node: (
          <ResumeDetailPage
            accessToken={activeSession.access_token}
            resumeId={selectedResumeId}
            onBack={() => setMainView('resumes')}
            onOpenInBuilder={() => setMainView('aiResumeBuilder')}
          />
        ),
      }
    }

    if (mainView === 'aiResumeBuilder') {
      return {
        key: 'aiResumeBuilder',
        node: (
          <AIResumeBuilderPage
            accessToken={activeSession.access_token}
            resumeId={selectedResumeId}
            onBack={() => setMainView('board')}
            onOpenResumes={() => setMainView('resumes')}
          />
        ),
      }
    }

    return {
      key: 'board',
      node: (
        <KanbanBoard
          accessToken={activeSession.access_token}
          userEmail={activeSession.user.email ?? ''}
          onLogout={handleLogout}
          onOpenAnalytics={(applications) => {
            setAnalyticsApplications(applications)
            setMainView('analytics')
          }}
          onOpenResumes={() => setMainView('resumes')}
          onOpenAIBuilder={() => {
            setSelectedResumeId(null)
            setMainView('aiResumeBuilder')
          }}
        />
      ),
    }
  }

  const { key: viewKey, node: viewNode } = renderMainView()

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={viewKey}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
      >
        {viewNode}
      </motion.div>
    </AnimatePresence>
  )
}
