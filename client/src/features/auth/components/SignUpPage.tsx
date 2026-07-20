import { useState } from 'react'
import { ArrowRight, MailCheck } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { signInWithGoogle } from '@/lib/googleAuth'
import { AuthShell } from './AuthShell'
import { Button } from '@/components/ui/button'
import { GoogleGlyph } from '@/components/GoogleGlyph'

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
      setError(error.message)
      setLoading(false)
      return
    }

    if (data.session === null) setNeedsConfirm(true)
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
    return (
      <AuthShell
        title="Check your email"
        subtitle={`We sent a confirmation link to ${email}.`}
        footer={
          <Button
            type="button"
            variant="ghost"
            onClick={onSwitchToLogin}
            className="h-auto w-auto auth-text-button"
          >
            Back to sign in
          </Button>
        }
      >
        <div className="auth-confirmation">
          <span>
            <MailCheck size={24} aria-hidden="true" />
          </span>
          <p>
            Open the link in your inbox to finish creating your account, then
            come back here to sign in.
          </p>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="Build a calmer, more organized internship search."
      footer={
        <>
          Already have an account?{' '}
          <Button
            type="button"
            variant="ghost"
            onClick={onSwitchToLogin}
            className="h-auto w-auto auth-text-button"
          >
            Sign in
          </Button>
        </>
      }
    >
      <Button
        type="button"
        variant="ghost"
        onClick={() => void handleGoogleSignIn()}
        disabled={googleLoading}
        className="h-auto w-full auth-google-button"
      >
        <GoogleGlyph />
        {googleLoading ? 'Redirecting…' : 'Continue with Google'}
      </Button>
      {googleError && (
        <p className="auth-google-error" role="alert">
          {googleError}
        </p>
      )}

      <div className="auth-divider-row">
        <span className="auth-divider-line" />
        <span className="auth-divider-text">or</span>
        <span className="auth-divider-line" />
      </div>

      <form onSubmit={handleSubmit} className="auth-form">
        <FieldLabel label="Full name" htmlFor="signup-name">
          <input
            id="signup-name"
            type="text"
            required
            autoComplete="name"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            placeholder="Jane Doe"
            className="auth-input"
          />
        </FieldLabel>
        <FieldLabel label="Email" htmlFor="signup-email">
          <input
            id="signup-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            className="auth-input"
          />
        </FieldLabel>
        <FieldLabel label="Password" htmlFor="signup-password">
          <input
            id="signup-password"
            type="password"
            required
            minLength={6}
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 6 characters"
            className="auth-input"
          />
        </FieldLabel>
        {error && (
          <p className="auth-error" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" variant="ghost" disabled={loading} className="h-auto auth-submit">
          <span>{loading ? 'Creating account…' : 'Create account'}</span>
          {!loading && <ArrowRight size={16} aria-hidden="true" />}
        </Button>
      </form>
    </AuthShell>
  )
}

function FieldLabel({
  label,
  htmlFor,
  children,
}: {
  label: string
  htmlFor: string
  children: React.ReactNode
}) {
  return (
    <label htmlFor={htmlFor} className="auth-field">
      <span>{label}</span>
      {children}
    </label>
  )
}
