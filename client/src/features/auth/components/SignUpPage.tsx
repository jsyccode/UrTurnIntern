import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { signInWithGoogle } from '@/lib/googleAuth'
import { AuthShell } from './AuthShell'

// SignUpPage: registers a new user with Supabase.
// Key behaviors:
// - Collects `fullName`, `email`, and `password`.
// - Calls `supabase.auth.signUp` which may return a session OR trigger
//   email confirmation depending on your Supabase project settings.
// - If `data.session === null`, the user must confirm their email and
//   sign in after confirmation. We show a confirmation message in that case.

interface Props {
  onSwitchToLogin: () => void
}

export function SignUpPage({ onSwitchToLogin }: Props) {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [needsConfirm, setNeedsConfirm] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [googleError, setGoogleError] = useState<string | null>(null)

  // Sign-up flow:
  // 1. Basic client-side validation (password length).
  // 2. Call `supabase.auth.signUp` with the user's credentials and
  //    optional metadata (`full_name`) stored in user `app_metadata`.
  // 3. Supabase returns `data.session` when an immediate session is
  //    created (e.g., no email confirmation required). If `null`, we show
  //    a message telling the user to check their email.
  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }

    setLoading(true)
    setError(null)

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    })

    if (error) {
      // Display any Supabase error (e.g., email already in use).
      setError(error.message)
      setLoading(false)
      return
    }

    // If no session returned, the user must confirm their email first.
    if (data.session === null) {
      setNeedsConfirm(true)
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

  if (needsConfirm) {
    // Show an instruction screen asking the user to confirm their email.
    return (
      <AuthShell
        title="Check your email"
        subtitle={`We sent a confirmation link to ${email}. Click it to finish creating your account.`}
        footer={
          <button
            type="button"
            onClick={onSwitchToLogin}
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
            Back to sign in
          </button>
        }
      >
        <p style={{ fontSize: 13, color: '#475569', margin: 0 }}>
          You can close this tab — once confirmed, come back and sign in.
        </p>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="Start tracking internship applications in one place."
      footer={
        <>
          Already have an account?{' '}
          <button
            type="button"
            onClick={onSwitchToLogin}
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
            Sign in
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
        <FieldLabel label="Full name">
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Jane Doe"
            style={inputStyle}
          />
        </FieldLabel>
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
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 6 characters"
            style={inputStyle}
          />
        </FieldLabel>
        {error && (
          <p style={{ color: '#dc2626', fontSize: 12, margin: 0 }}>{error}</p>
        )}
        <button type="submit" disabled={loading} style={buttonStyle}>
          {loading ? 'Creating account…' : 'Create account'}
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
