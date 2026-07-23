import { useState } from 'react'
import { ArrowRight, Eye, EyeOff, LoaderCircle } from 'lucide-react'
import { BlurFade } from '@/components/ui/blur-fade'
import { RippleButton } from '@/components/ui/ripple-button'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { AuthShell } from './AuthShell'

interface Props {
  onSuccess: () => void
  onCancel: () => void
}

export function ResetPasswordPage({ onSuccess, onCancel }: Props) {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setLoading(true)
    setError(null)

    const { error } = await supabase.auth.updateUser({ password })

    if (error) {
      setError(error.message)
      setLoading(false)
      return
    }

    onSuccess()
  }

  async function handleCancel() {
    await supabase.auth.signOut()
    onCancel()
  }

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Set a new password to finish resetting your account."
      footer={
        <Button
          type="button"
          variant="ghost"
          onClick={() => void handleCancel()}
          className="h-auto w-auto auth-text-button"
        >
          Cancel and sign in
        </Button>
      }
    >
      <form onSubmit={handleSubmit} className="auth-form">
        <FieldLabel label="New password" htmlFor="reset-password">
          <div className="auth-password-field">
            <input
              id="reset-password"
              type={showPassword ? 'text' : 'password'}
              required
              minLength={6}
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="At least 6 characters"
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
        <FieldLabel label="Confirm new password" htmlFor="reset-confirm-password">
          <input
            id="reset-confirm-password"
            type={showPassword ? 'text' : 'password'}
            required
            minLength={6}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            placeholder="Re-enter your new password"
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
          <span>{loading ? 'Updating…' : 'Update password'}</span>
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
