import { createContext, useContext } from 'react'

// Context + hook for the toast system, kept in a non-component file so the
// provider component (Toast.tsx) can be fast-refresh friendly (a file that
// exports a component shouldn't also export hooks/values).

export type ToastType = 'success' | 'error' | 'info'

export type ToastContextValue = {
  showToast: (message: string, type?: ToastType) => void
}

export const ToastContext = createContext<ToastContextValue | null>(null)

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within a ToastProvider')
  return ctx
}
