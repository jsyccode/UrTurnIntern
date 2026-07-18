import './index.css'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { bootstrapGoogleConnections } from '@/lib/googleAuth'
import { useToast } from '@/components/toastContext'
import { LandingPage } from '@/features/landing/components/LandingPage'
import { LoginPage } from '@/features/auth/components/LoginPage'
import { SignUpPage } from '@/features/auth/components/SignUpPage'
import { KanbanBoard } from '@/features/kanban/components/KanbanBoard'
import { AnalyticsDashboard } from '@/features/analytics/components/AnalyticsDashboard'
import { ResumeLibraryPage } from '@/features/resumes/components/ResumeLibraryPage'
import { ResumeDetailPage } from '@/features/resumes/components/ResumeDetailPage'
import { AIResumeBuilderPage } from '@/features/resumeBuilder/components/AIResumeBuilderPage'
import { NotificationsPage } from '@/features/notifications/components/NotificationsPage'
import type { Application } from '@/features/applications/types'

type MainView = 'board' | 'analytics' | 'resumes' | 'resumeDetail' | 'aiResumeBuilder' | 'notifications'

// Query params that external links (Gmail OAuth return, notification
// "add application" links) attach to the site root. When one arrives on the
// landing page, forward it to /app where the existing handlers live.
const APP_PARAM_KEYS = [
  'gmail',
  'google',
  'company',
  'role',
  'platform',
  'url',
  'deadline',
  'jobDescription',
  'notes',
]

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [loadingSession, setLoadingSession] = useState(true)
  const navigate = useNavigate()
  const { showToast } = useToast()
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

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session)
      setLoadingSession(false)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)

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
    navigate('/')
  }

  if (loadingSession) {
    return (
      <div className="flex min-h-dvh items-center justify-center text-sm text-muted-foreground">
        Loading…
      </div>
    )
  }

  return (
    <Routes>
      <Route path="/" element={<LandingRoute session={session} />} />
      <Route
        path="/login"
        element={
          session ? (
            <Navigate to="/app" replace />
          ) : (
            <LoginPage onSwitchToSignUp={() => navigate('/signup')} />
          )
        }
      />
      <Route
        path="/signup"
        element={
          session ? (
            <Navigate to="/app" replace />
          ) : (
            <SignUpPage onSwitchToLogin={() => navigate('/login')} />
          )
        }
      />
      <Route
        path="/app"
        element={
          session ? (
            <AuthedApp session={session} onLogout={handleLogout} />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

// "/" renders the marketing landing page — unless an external link attached an
// app query param (OAuth return / add-application prefill), in which case the
// visit is really for the app and gets forwarded with its query intact.
function LandingRoute({ session }: { session: Session | null }) {
  const { search } = useLocation()
  const params = new URLSearchParams(search)
  if (APP_PARAM_KEYS.some((key) => params.has(key))) {
    return <Navigate to={`/app${search}`} replace />
  }
  return <LandingPage isAuthed={Boolean(session)} />
}

// The signed-in application. Internal navigation between board / analytics /
// resumes / notifications stays state-driven (as before routing was added).
function AuthedApp({
  session,
  onLogout,
}: {
  session: Session
  onLogout: () => void | Promise<void>
}) {
  const [mainView, setMainView] = useState<MainView>(() =>
    new URL(window.location.href).searchParams.has('gmail') ? 'notifications' : 'board'
  )
  const [selectedResumeId, setSelectedResumeId] = useState<string | null>(null)
  const [analyticsApplications, setAnalyticsApplications] = useState<Application[]>([])

  if (mainView === 'analytics') {
    return (
      <AnalyticsDashboard
        applications={analyticsApplications}
        userEmail={session.user.email ?? ''}
        onBack={() => setMainView('board')}
        onOpenBoard={() => setMainView('board')}
        onOpenResumes={() => setMainView('resumes')}
        onLogout={onLogout}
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

  if (mainView === 'notifications') {
    return (
      <NotificationsPage
        accessToken={session.access_token}
        onBack={() => setMainView('board')}
      />
    )
  }

  return (
    <KanbanBoard
      accessToken={session.access_token}
      userEmail={session.user.email ?? ''}
      onLogout={onLogout}
      onOpenAnalytics={(applications) => {
        setAnalyticsApplications(applications)
        setMainView('analytics')
      }}
      onOpenResumes={() => setMainView('resumes')}
      onOpenAIBuilder={() => {
        setSelectedResumeId(null)
        setMainView('aiResumeBuilder')
      }}
      onOpenNotifications={() => setMainView('notifications')}
    />
  )
}
