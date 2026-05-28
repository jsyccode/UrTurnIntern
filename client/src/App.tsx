import './index.css'
import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { LoginPage } from '@/features/auth/components/LoginPage'
import { SignUpPage } from '@/features/auth/components/SignUpPage'
import { KanbanBoard } from '@/features/kanban/components/KanbanBoard'
import { DocumentLibrary } from '@/features/documents/components/DocumentLibrary'

type AuthView = 'login' | 'signup'
type MainView = 'board' | 'documents'

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [loadingSession, setLoadingSession] = useState(true)
  const [view, setView] = useState<AuthView>('login')
  const [mainView, setMainView] = useState<MainView>('board')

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

  if (mainView === 'documents') {
    return <DocumentLibrary onBack={() => setMainView('board')} />
  }

  return (
    <KanbanBoard
      accessToken={session.access_token}
      userEmail={session.user.email ?? ''}
      onLogout={handleLogout}
      onOpenDocuments={() => setMainView('documents')}
    />
  )
}
