import { useEffect, type ReactNode } from "react"
import { AnimatePresence, motion } from "motion/react"
import { X } from "lucide-react"

interface AnimatedDrawerProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children: ReactNode
  modal?: boolean
}

export function AnimatedDrawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  modal = true,
}: AnimatedDrawerProps) {
  useEffect(() => {
    if (!open) return

    const previousOverflow = document.body.style.overflow
    if (modal) document.body.style.overflow = "hidden"

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose()
    }

    document.addEventListener("keydown", handleKeyDown)
    return () => {
      if (modal) document.body.style.overflow = previousOverflow
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [modal, onClose, open])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className={`fixed inset-0 z-40 ${modal ? '' : 'pointer-events-none'}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          {modal && (
            <button
              type="button"
              aria-label={`Close ${title}`}
              onClick={onClose}
              className="absolute inset-0 bg-app-deep/20 backdrop-blur-[2px]"
            />
          )}
          <motion.aside
            className={`pointer-events-auto absolute inset-y-0 right-0 flex w-[min(390px,100vw)] flex-col border-l border-app-border bg-app-bg ${
              modal ? 'shadow-2xl' : 'shadow-xl'
            }`}
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
          >
            <div className="flex items-start justify-between border-b border-app-border bg-app-panel px-5 py-4">
              <div>
                <h2 className="text-sm font-semibold text-app-ink">{title}</h2>
                {subtitle && <p className="mt-0.5 text-xs text-app-muted">{subtitle}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-2 text-app-faint transition hover:bg-app-soft hover:text-app-ink"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
