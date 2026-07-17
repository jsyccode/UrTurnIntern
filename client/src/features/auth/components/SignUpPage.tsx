import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { signInWithGoogle } from '@/lib/googleAuth'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthShell, GoogleIcon } from './AuthShell'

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
            className="font-medium text-primary hover:underline"
          >
            Back to sign in
          </button>
        }
      >
        <p className="text-sm text-muted-foreground">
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
            className="font-medium text-primary hover:underline"
          >
            Sign in
          </button>
        </>
      }
    >
      <Button
        type="button"
        variant="outline"
        onClick={() => void handleGoogleSignIn()}
        disabled={googleLoading}
        className="h-11 w-full gap-2"
      >
        <GoogleIcon className="size-4" />
        {googleLoading ? 'Redirecting…' : 'Continue with Google'}
      </Button>
      {googleError && (
        <p className="mt-2 text-xs text-destructive">{googleError}</p>
      )}

      <div className="my-4 flex items-center gap-2.5">
        <span className="h-px flex-1 bg-border" />
        <span className="text-xs text-muted-foreground">or</span>
        <span className="h-px flex-1 bg-border" />
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="signup-fullname">Full name</Label>
          <Input
            id="signup-fullname"
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Jane Doe"
            className="h-11"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="signup-email">Email</Label>
          <Input
            id="signup-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="h-11"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="signup-password">Password</Label>
          <Input
            id="signup-password"
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 6 characters"
            className="h-11"
          />
        </div>
        {error && <p className="text-xs text-destructive">{error}</p>}
        <Button type="submit" disabled={loading} className="mt-1 h-11 w-full">
          {loading ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
    </AuthShell>
  )
}
