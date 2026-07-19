import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { signInWithGoogle } from '@/lib/googleAuth'
import { AuthShell } from './AuthShell'

// LoginPage: simple UI for signing a user in using Supabase's client SDK.
// Key behaviors:
// - Collects `email` and `password` from the user.
// - Calls `supabase.auth.signInWithPassword` to authenticate.
// - If successful, Supabase client updates the local session and the
//   `onAuthStateChange` listener in `App.tsx` will pick up the new session.
// - If sign-in fails, shows the returned error message to the user.

interface Props {
  onSwitchToSignUp: () => void
}

export function LoginPage({ onSwitchToSignUp }: Props) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [googleError, setGoogleError] = useState<string | null>(null)

  // Called when the sign-in form is submitted.
  // Steps:
  // 1. Prevent default form submission.
  // 2. Call Supabase `signInWithPassword` with provided credentials.
  // 3. If Supabase returns an error, display it. On success, the SDK will
  //    update the client session (no further action needed here).
  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      // Show a human-friendly error message returned by Supabase.
      setError(error.message)
    }
    setLoading(false)
  }

  // Redirects the browser to Google's consent screen. On success the page
  // navigates away, so there's no "logged in" state to set here — App.tsx's
  // onAuthStateChange listener picks up the returning session.
  async function handleGoogleSignIn() {
    setGoogleLoading(true)
    setGoogleError(null)
    const { error } = await signInWithGoogle()
    if (error) {
      setGoogleError(error)
      setGoogleLoading(false)
    }
  }

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to continue tracking your applications."
      footer={
        <>
          Don&apos;t have an account?{' '}
          <button
            type="button"
            onClick={onSwitchToSignUp}
            style={{
              background: 'none',
              border: 'none',
              color: '#10b981',
              fontWeight: 500,
              cursor: 'pointer',
              padding: 0,
              fontSize: 13,
            }}
          >
            Sign up
          </button>
        </>
      }
    >
      <button
        type="button"
        onClick={() => void handleGoogleSignIn()}
        disabled={googleLoading}
        style={googleButtonStyle}
      >
        {googleLoading ? 'Redirecting…' : 'Continue with Google'}
      </button>
      {googleError && (
        <p style={{ color: '#dc2626', fontSize: 12, margin: '8px 0 0' }}>{googleError}</p>
      )}

      <div style={dividerRowStyle}>
        <span style={dividerLineStyle} />
        <span style={{ fontSize: 12, color: '#94a3b8' }}>or</span>
        <span style={dividerLineStyle} />
      </div>

      <form
        onSubmit={handleSubmit}
        style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
      >
        <FieldLabel label="Email">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            style={inputStyle}
          />
        </FieldLabel>
        <FieldLabel label="Password">
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            style={inputStyle}
          />
        </FieldLabel>
        {error && (
          <p style={{ color: '#dc2626', fontSize: 12, margin: 0 }}>{error}</p>
        )}
        <button type="submit" disabled={loading} style={buttonStyle}>
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </AuthShell>
  )
}

function FieldLabel({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontSize: 12, color: '#475569', fontWeight: 500 }}>
        {label}
      </span>
      {children}
    </label>
  )
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '9px 11px',
  border: '1px solid #e2e8f0',
  borderRadius: 8,
  fontSize: 14,
  outline: 'none',
  background: 'white',
  color: '#0f172a',
  boxSizing: 'border-box',
}

const buttonStyle: React.CSSProperties = {
  marginTop: 8,
  padding: '10px 14px',
  background: '#0f172a',
  color: 'white',
  border: 'none',
  borderRadius: 8,
  fontSize: 14,
  fontWeight: 500,
  cursor: 'pointer',
}

const googleButtonStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 14px',
  background: 'white',
  color: '#0f172a',
  border: '1px solid #e2e8f0',
  borderRadius: 8,
  fontSize: 14,
  fontWeight: 500,
  cursor: 'pointer',
  boxSizing: 'border-box',
}

const dividerRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  margin: '16px 0',
}

const dividerLineStyle: React.CSSProperties = {
  flex: 1,
  height: 1,
  background: '#e2e8f0',
}
