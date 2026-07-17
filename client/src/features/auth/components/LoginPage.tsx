import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { signInWithGoogle } from '@/lib/googleAuth'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthShell, GoogleIcon } from './AuthShell'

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
            className="font-medium text-primary hover:underline"
          >
            Sign up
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
          <Label htmlFor="login-email">Email</Label>
          <Input
            id="login-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="h-11"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="login-password">Password</Label>
          <Input
            id="login-password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="h-11"
          />
        </div>
        {error && <p className="text-xs text-destructive">{error}</p>}
        <Button type="submit" disabled={loading} className="mt-1 h-11 w-full">
          {loading ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </AuthShell>
  )
}
