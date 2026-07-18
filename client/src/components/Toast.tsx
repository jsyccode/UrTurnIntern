import { useCallback, useState, type ReactNode } from 'react'
import { ToastContext, type ToastType } from './toastContext'

// Lightweight app-wide toast system. Wrap the app in <ToastProvider> once, then
// call `useToast().showToast(message, type)` from anywhere (see toastContext) to
// pop a transient notification. No external dependency — just context + a fixed
// container.

type Toast = { id: number; message: string; type: ToastType }

const TOAST_STYLES: Record<ToastType, string> = {
  success: 'border-status-offer-badge bg-status-offer-soft text-status-offer',
  error: 'border-destructive/30 bg-destructive/10 text-destructive',
  info: 'border-border bg-card text-foreground',
}

let nextId = 0

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const showToast = useCallback(
    (message: string, type: ToastType = 'info') => {
      const id = nextId++
      setToasts((prev) => [...prev, { id, message, type }])
      window.setTimeout(() => dismiss(id), 5000)
    },
    [dismiss],
  )

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex w-72 flex-col gap-2">
        {toasts.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => dismiss(t.id)}
            className={`rounded-xl border px-3 py-2 text-left text-xs shadow-sm transition hover:opacity-90 ${TOAST_STYLES[t.type]}`}
          >
            {t.message}
          </button>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
