import { useState } from 'react'
import { ArrowRight, LoaderCircle, MailCheck } from 'lucide-react'
import { BlurFade } from '@/components/ui/blur-fade'
import { RippleButton } from '@/components/ui/ripple-button'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { AuthShell } from './AuthShell'

interface Props {
  onSwitchToLogin: () => void
}

export function ForgotPasswordPage({ onSwitchToLogin }: Props) {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError(null)

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin,
    })

    if (error) setError(error.message)
    else setSent(true)

    setLoading(false)
  }

  if (sent) {
    return (
      <AuthShell
        title="Check your email"
        subtitle={`We sent a password reset link to ${email}.`}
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
            Open the link in your inbox to choose a new password, then come
            back here to sign in.
          </p>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your email and we'll send you a link to get back in."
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
      <form onSubmit={handleSubmit} className="auth-form">
        <FieldLabel label="Email" htmlFor="forgot-email">
          <input
            id="forgot-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            className="auth-input"
          />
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
          <span>{loading ? 'Sending…' : 'Send reset link'}</span>
          {loading ? (
            <LoaderCircle className="auth-spinner" size={16} aria-hidden="true" />
          ) : (
            <ArrowRight size={16} aria-hidden="true" />
          )}
        </RippleButton>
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
