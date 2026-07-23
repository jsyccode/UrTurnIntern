import './index.css'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { bootstrapGoogleConnections } from '@/lib/googleAuth'
import { useToast } from '@/components/toastContext'
import { LoginPage } from '@/features/auth/components/LoginPage'
import { SignUpPage } from '@/features/auth/components/SignUpPage'
import { ForgotPasswordPage } from '@/features/auth/components/ForgotPasswordPage'
import { ResetPasswordPage } from '@/features/auth/components/ResetPasswordPage'
import { KanbanBoard } from '@/features/kanban/components/KanbanBoard'
import { AnalyticsDashboard } from '@/features/analytics/components/AnalyticsDashboard'
import { ResumeLibraryPage } from '@/features/resumes/components/ResumeLibraryPage'
import { ResumeDetailPage } from '@/features/resumes/components/ResumeDetailPage'
import { AIResumeBuilderPage } from '@/features/resumeBuilder/components/AIResumeBuilderPage'
import { NotificationsPage } from '@/features/notifications/components/NotificationsPage'
import { useUnreadNotificationCount } from '@/features/notifications/hooks/useUnreadNotificationCount'
import { InterviewPracticePage } from '@/features/interviewPractice/components/InterviewPracticePage'
import type { Application } from '@/features/applications/types'

type AuthView = 'login' | 'signup' | 'forgotPassword'
type MainView = 'board' | 'analytics' | 'resumes' | 'resumeDetail' | 'aiResumeBuilder' | 'notifications' | 'interviewPractice'

function getInitialPracticeApplicationId() {
  const params = new URLSearchParams(window.location.search)
  return params.get('view') === 'interviewPractice' ? params.get('applicationId') : null
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [loadingSession, setLoadingSession] = useState(true)
  const [sessionError, setSessionError] = useState<string | null>(null)
  const [view, setView] = useState<AuthView>('login')
  const [passwordRecovery, setPasswordRecovery] = useState(false)
  const [practiceApplicationId, setPracticeApplicationId] = useState<string | null>(
    () => getInitialPracticeApplicationId()
  )
  const [mainView, setMainView] = useState<MainView>(() =>
    getInitialPracticeApplicationId()
      ? 'interviewPractice'
      : new URL(window.location.href).searchParams.has('gmail')
      ? 'notifications'
      : 'board'
  )
  const [selectedResumeId, setSelectedResumeId] = useState<string | null>(null)
  const [analyticsApplications, setAnalyticsApplications] = useState<Application[]>([])
  const { showToast } = useToast()
  const { unreadCount: notificationUnreadCount, setUnreadCount: setNotificationUnreadCount } =
    useUnreadNotificationCount(session?.access_token ?? '')
  // Supabase only attaches `provider_refresh_token` to the session on the
  // FIRST post-redirect auth event after a "Continue with Google" sign-in
  // (absent on later restored/refreshed sessions). Guards against double-
  // posting it to the bootstrap endpoint if the event re-fires.
  const bootstrappedGoogleRef = useRef(false)

  // Registers a single provider grant as both a Gmail and Calendar connection.
  // Must never break sign-in: any failure here just falls back to the
  // existing per-feature "Connect" buttons.
  const runGoogleBootstrap = useCallback(
    async (accessToken: string, providerRefreshToken: string) => {
      try {
        const result = await bootstrapGoogleConnections(providerRefreshToken, accessToken)
        if (result.gmail === 'connected' || result.calendar === 'connected') {
          showToast('Google connected — Gmail and Calendar are ready to go.', 'success')
        } else {
          showToast(
            "Signed in with Google, but couldn't set up Gmail/Calendar. Connect them from Notifications.",
            'error'
          )
        }
      } catch {
        showToast(
          "Signed in with Google, but couldn't set up Gmail/Calendar. Connect them from Notifications.",
          'error'
        )
      }
    },
    [showToast]
  )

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

      if (_event === 'PASSWORD_RECOVERY') setPasswordRecovery(true)

      const providerRefreshToken = newSession?.provider_refresh_token
      if (providerRefreshToken && newSession && !bootstrappedGoogleRef.current) {
        bootstrappedGoogleRef.current = true
        // Effect-triggered async work is deferred to a microtask (repo idiom
        // for satisfying react-hooks/set-state-in-effect — see useGoogleMail).
        void Promise.resolve().then(() =>
          runGoogleBootstrap(newSession.access_token, providerRefreshToken)
        )
      }
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [runGoogleBootstrap])

  async function handleLogout() {
    await supabase.auth.signOut()
  }

  function openInterviewPractice(applicationId: string) {
    setPracticeApplicationId(applicationId)
    setMainView('interviewPractice')
  }

  function returnToBoardFromPractice() {
    setMainView('board')
    setPracticeApplicationId(null)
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

  if (passwordRecovery) {
    return (
      <ResetPasswordPage
        onSuccess={() => {
          setPasswordRecovery(false)
          showToast('Password updated — you’re all set.', 'success')
        }}
        onCancel={() => setPasswordRecovery(false)}
      />
    )
  }

  if (!session) {
    if (view === 'signup') {
      return <SignUpPage onSwitchToLogin={() => setView('login')} />
    }
    if (view === 'forgotPassword') {
      return <ForgotPasswordPage onSwitchToLogin={() => setView('login')} />
    }
    return (
      <LoginPage
        onSwitchToSignUp={() => setView('signup')}
        onForgotPassword={() => setView('forgotPassword')}
      />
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
            onOpenJobFitTailoring={() => {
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
          onOpenJobFitTailoring={() => {
            setSelectedResumeId(null)
            setMainView('aiResumeBuilder')
          }}
          onOpenNotifications={() => {
            setNotificationUnreadCount(0)
            setMainView('notifications')
          }}
          notificationUnreadCount={notificationUnreadCount}
          onOpenInterviewPractice={openInterviewPractice}
        />
      ),
    }
  }

  const { key: viewKey, node: viewNode } = renderMainView()

  if (mainView === 'notifications') {
    return (
      <NotificationsPage
        accessToken={session.access_token}
        onBack={() => setMainView('board')}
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
