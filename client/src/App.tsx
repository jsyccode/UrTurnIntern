import './index.css'
import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { LoginPage } from '@/features/auth/components/LoginPage'
import { SignUpPage } from '@/features/auth/components/SignUpPage'
import { KanbanBoard } from '@/features/kanban/components/KanbanBoard'
import { AnalyticsDashboard } from '@/features/analytics/components/AnalyticsDashboard'
import { ResumeLibraryPage } from '@/features/resumes/components/ResumeLibraryPage'
import { ResumeDetailPage } from '@/features/resumes/components/ResumeDetailPage'
import { AIResumeBuilderPage } from '@/features/resumeBuilder/components/AIResumeBuilderPage'
import { InterviewPracticePage } from '@/features/interviewPractice/components/InterviewPracticePage'
import type { Application } from '@/features/applications/types'

type AuthView = 'login' | 'signup'
type MainView = 'board' | 'analytics' | 'resumes' | 'resumeDetail' | 'aiResumeBuilder' | 'interviewPractice'

function getInitialPracticeApplicationId() {
  const params = new URLSearchParams(window.location.search)
  return params.get('view') === 'interviewPractice' ? params.get('applicationId') : null
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [loadingSession, setLoadingSession] = useState(true)
  const [view, setView] = useState<AuthView>('login')
  const [practiceApplicationId, setPracticeApplicationId] = useState<string | null>(
    () => getInitialPracticeApplicationId()
  )
  const [mainView, setMainView] = useState<MainView>(() =>
    getInitialPracticeApplicationId() ? 'interviewPractice' : 'board'
  )
  const [selectedResumeId, setSelectedResumeId] = useState<string | null>(null)
  const [analyticsApplications, setAnalyticsApplications] = useState<Application[]>([])

  useEffect(() => {
    let active = true

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session)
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

  function openInterviewPracticeTab(applicationId: string) {
    const url = new URL(window.location.href)
    url.search = ''
    url.hash = ''
    url.searchParams.set('view', 'interviewPractice')
    url.searchParams.set('applicationId', applicationId)
    window.open(url.toString(), '_blank', 'noopener,noreferrer')
  }

  function returnToBoardFromPractice() {
    setMainView('board')
    setPracticeApplicationId(null)
    if (new URLSearchParams(window.location.search).get('view') === 'interviewPractice') {
      window.history.replaceState({}, '', window.location.pathname)
    }
  }

  if (loadingSession) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#64748b',
          fontSize: 14,
        }}
      >
        Loading…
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

  if (mainView === 'analytics') {
    return (
      <AnalyticsDashboard
        applications={analyticsApplications}
        userEmail={session.user.email ?? ''}
        onBack={() => setMainView('board')}
        onOpenBoard={() => setMainView('board')}
        onOpenResumes={() => setMainView('resumes')}
        onLogout={handleLogout}
      />
    )
  }

  if (mainView === 'resumes') {
    return (
      <ResumeLibraryPage
        accessToken={session.access_token}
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
    )
  }

  if (mainView === 'resumeDetail' && selectedResumeId) {
    return (
      <ResumeDetailPage
        accessToken={session.access_token}
        resumeId={selectedResumeId}
        onBack={() => setMainView('resumes')}
        onOpenInBuilder={() => setMainView('aiResumeBuilder')}
      />
    )
  }

  if (mainView === 'aiResumeBuilder') {
    return (
      <AIResumeBuilderPage
        accessToken={session.access_token}
        resumeId={selectedResumeId}
        onBack={() => setMainView('board')}
        onOpenResumes={() => setMainView('resumes')}
      />
    )
  }

  if (mainView === 'interviewPractice' && practiceApplicationId) {
    return (
      <InterviewPracticePage
        accessToken={session.access_token}
        applicationId={practiceApplicationId}
        onBack={returnToBoardFromPractice}
      />
    )
  }

  return (
    <KanbanBoard
      accessToken={session.access_token}
      userEmail={session.user.email ?? ''}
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
      onOpenInterviewPractice={openInterviewPracticeTab}
    />
  )
}
