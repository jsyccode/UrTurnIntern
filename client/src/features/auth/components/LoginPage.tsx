import { useState } from 'react'
import {
  ArrowRight,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
} from 'lucide-react'
import { BlurFade } from '@/components/ui/blur-fade'
import { RippleButton } from '@/components/ui/ripple-button'
import { Button } from '@/components/ui/button'
import { GoogleGlyph } from '@/components/GoogleGlyph'
import { supabase } from '@/lib/supabase'
import { signInWithGoogle } from '@/lib/googleAuth'
import { AuthShell } from './AuthShell'

interface Props {
  onSwitchToSignUp: () => void
  onForgotPassword: () => void
}

export function LoginPage({ onSwitchToSignUp, onForgotPassword }: Props) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [googleError, setGoogleError] = useState<string | null>(null)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError(null)

    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setError(error.message)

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
      subtitle="Pick up where you left off and keep your search moving."
      footer={
        <>
          New to UrTurnIntern?{' '}
          <Button
            type="button"
            variant="ghost"
            onClick={onSwitchToSignUp}
            className="h-auto w-auto auth-text-button"
          >
            Create an account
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
        <FieldLabel label="Email" htmlFor="login-email">
          <input
            id="login-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            className="auth-input"
          />
        </FieldLabel>
        <FieldLabel
          label="Password"
          htmlFor="login-password"
          labelExtra={
            <Button
              type="button"
              variant="ghost"
              onClick={onForgotPassword}
              className="h-auto w-auto auth-forgot-link"
            >
              Forgot password?
            </Button>
          }
        >
          <div className="auth-password-field">
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter your password"
              className="auth-input"
            />
            <Button
              type="button"
              variant="ghost"
              className="auth-password-toggle"
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
            >
              {showPassword ? (
                <EyeOff size={16} aria-hidden="true" />
              ) : (
                <Eye size={16} aria-hidden="true" />
              )}
            </Button>
          </div>
        </FieldLabel>
        {error && (
          <BlurFade duration={0.2} offset={4}>
            <p className="auth-error" role="alert">
              {error}
            </p>
          </BlurFade>
        )}
        <RippleButton
          type="submit"
          disabled={loading}
          className="auth-submit"
          rippleColor="#ddd6fe"
        >
          <span>{loading ? 'Signing in…' : 'Sign in'}</span>
          {loading ? (
            <LoaderCircle className="auth-spinner" size={16} aria-hidden="true" />
          ) : (
            <ArrowRight size={16} aria-hidden="true" />
          )}
        </RippleButton>
        <p className="auth-trust-note">
          <LockKeyhole size={12} aria-hidden="true" />
          Your application data stays private to your account.
        </p>
      </form>
    </AuthShell>
  )
}

function FieldLabel({
  label,
  htmlFor,
  labelExtra,
  children,
}: {
  label: string
  htmlFor: string
  labelExtra?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <label htmlFor={htmlFor} className="auth-field">
      <span className="auth-field-label-row">
        {label}
        {labelExtra}
      </span>
      {children}
    </label>
  )
}
