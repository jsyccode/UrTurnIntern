import './index.css'
import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { LoginPage } from '@/features/auth/components/LoginPage'
import { SignUpPage } from '@/features/auth/components/SignUpPage'
import { KanbanBoard } from '@/features/kanban/components/KanbanBoard'
import { DocumentLibrary } from '@/features/documents/components/DocumentLibrary'
import { AnalyticsDashboard } from '@/features/analytics/components/AnalyticsDashboard'
import { SAMPLE_DOCUMENTS } from '@/features/documents/sampleDocuments'
import type { ApplicationDocument, Document } from '@/features/documents/types'
import type { UploadInput } from '@/features/documents/components/UploadDropzone'
import type { Application } from '@/features/applications/types'

// App-level component: wires client-side Supabase session state to the UI.
// Responsibilities:
// - Load the current Supabase `Session` on mount.
// - Subscribe to auth state changes so the app reacts to sign-in/sign-out.
// - While session is loading, show a loading placeholder.
// - If not authenticated, render `LoginPage` or `SignUpPage`.
// - If authenticated, render the protected `KanbanBoard` and pass the
//   `accessToken` down so child components can call the server API.

type AuthView = 'login' | 'signup'
type MainView = 'board' | 'documents' | 'analytics'

export default function App() {
    // `session` holds the Supabase session object returned by the client SDK.
    // It contains `access_token` (used to authenticate server requests)
    // and `user` information (id, email, etc.).
    const [session, setSession] = useState<Session | null>(null)
    // `loadingSession` prevents rendering UI before we know auth status.
    const [loadingSession, setLoadingSession] = useState(true)
    // Local UI state to switch between login and sign-up views.
    const [view, setView] = useState<AuthView>('login')
    // Local UI state to switch between the board and documents views.
    const [mainView, setMainView] = useState<MainView>('board')
    const [analyticsApplications, setAnalyticsApplications] = useState<Application[]>([])
    const [documents, setDocuments] = useState<Document[]>(SAMPLE_DOCUMENTS)
    const [documentsByApplication, setDocumentsByApplication] = useState<Record<string, ApplicationDocument[]>>({})

    useEffect(() => {
        let active = true

        // Get the current session once on mount. `getSession()` returns the
        // session if the user is already signed in (e.g., persisted in the
        // browser), otherwise `data.session` will be `null`.
        supabase.auth.getSession().then(({ data }) => {
            if (!active) return
            setSession(data.session)
            setLoadingSession(false)
        })

        // Subscribe to auth state changes so the UI updates when sign-in/out
        // happens (e.g., user clicks sign out in another tab). The handler
        // receives the new session; we store that directly.
        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange((_event, newSession) => {
            setSession(newSession)
        })

        return () => {
            // Prevent state updates after unmount and unsubscribe from events.
            active = false
            subscription.unsubscribe()
        }
    }, [])

    // Simple wrapper to sign out via the Supabase client SDK. This will also
    // trigger the `onAuthStateChange` subscription above, clearing the session.
    async function handleLogout() {
        await supabase.auth.signOut()
    }

    function handleUploadDocument(input: UploadInput) {
        setDocuments(prev => [
            {
                id: crypto.randomUUID(),
                name: input.name,
                kind: input.kind,
                fileName: input.fileName,
                sizeBytes: input.sizeBytes,
                uploadedAt: new Date().toISOString(),
            },
            ...prev,
        ])
    }

    function handleDeleteDocument(id: string) {
        setDocuments(prev => prev.filter(document => document.id !== id))
        setDocumentsByApplication(current => {
            const next = Object.fromEntries(
                Object.entries(current).map(([applicationId, applicationDocuments]) => [
                    applicationId,
                    applicationDocuments.filter(document => (
                        document.source !== 'library' || document.libraryDocumentId !== id
                    )),
                ])
            )

            return next
        })
    }

    if (loadingSession) {
        // While the initial session check is in progress, show a full-screen
        // loading indicator so children don't attempt API calls without a token.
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
        // Not authenticated: render either login or sign-up UI. These UI
        // components use the client `supabase` instance to perform auth flows.
        return view === 'login' ? (
            <LoginPage onSwitchToSignUp={() => setView('signup')} />
        ) : (
            <SignUpPage onSwitchToLogin={() => setView('login')} />
        )
    }

    // Authenticated with the documents view selected: render the document library.
    if (mainView === 'documents') {
        return (
            <DocumentLibrary
                documents={documents}
                onBack={() => setMainView('board')}
                onDeleteDocument={handleDeleteDocument}
                onUploadDocument={handleUploadDocument}
            />
        )
    }

    if (mainView === 'analytics') {
        return (
            <AnalyticsDashboard
                applications={analyticsApplications}
                userEmail={session.user.email ?? ''}
                onBack={() => setMainView('board')}
                onOpenBoard={() => setMainView('board')}
                onOpenDocuments={() => setMainView('documents')}
                onLogout={handleLogout}
            />
        )
    }

    // Authenticated: render the protected application and pass down the
    // `accessToken` extracted from the session. Child components use the
    // token to authenticate server API requests (sent in Authorization header).
    return (
        <KanbanBoard
            accessToken={session.access_token}
            userEmail={session.user.email ?? ''}
            onLogout={handleLogout}
            onOpenDocuments={() => setMainView('documents')}
            onOpenAnalytics={(applications) => {
                setAnalyticsApplications(applications)
                setMainView('analytics')
            }}
            libraryDocuments={documents}
            documentsByApplication={documentsByApplication}
            onDocumentsByApplicationChange={setDocumentsByApplication}
        />
    )
}

// 1. App starts.

// 2. session is initially null.
//    loadingSession is initially true.
//    view is initially "login".

// 3. useEffect runs once.

// 4. App asks Supabase:
//    "Is there already a session?"

// 5. While waiting, App shows:
//    Loading…

// 6. Supabase responds.

// 7. If there is no session:
//    session = null
//    loadingSession = false
//    App shows LoginPage.

// 8. If there is a session:
//    session = Session object
//    loadingSession = false
//    App shows KanbanBoard.

// 9. App also listens for future auth changes.

// 10. If user logs in:
//     onAuthStateChange updates session.
//     App switches to KanbanBoard.

// 11. If user logs out:
//     signOut causes session to become null.
//     App switches back to LoginPage.
