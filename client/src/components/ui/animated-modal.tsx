import { useEffect, type ReactNode } from "react"
import { AnimatePresence, motion } from "motion/react"
import { X } from "lucide-react"

import { cn } from "@/lib/utils"

interface AnimatedModalProps {
  open: boolean
  onClose: () => void
  children: ReactNode
  className?: string
}

export function AnimatedModal({
  open,
  onClose,
  children,
  className,
}: AnimatedModalProps) {
  useEffect(() => {
    if (!open) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose()
    }

    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [onClose, open])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 [perspective:900px]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.button
            type="button"
            aria-label="Close application details"
            className="absolute inset-0 bg-app-deep/35 backdrop-blur-[3px]"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />
          <motion.section
            role="dialog"
            aria-modal="true"
            className={cn(
              "relative z-10 flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-app-border bg-app-panel shadow-[0_28px_90px_-28px_rgba(7,24,17,0.32)]",
              className
            )}
            initial={{ opacity: 0, scale: 0.9, rotateX: 12, y: 28 }}
            animate={{ opacity: 1, scale: 1, rotateX: 0, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, rotateX: 8, y: 20 }}
            transition={{ type: "spring", stiffness: 300, damping: 26 }}
          >
            <button
              type="button"
              onClick={onClose}
              className="absolute right-4 top-4 z-20 rounded-full border border-app-border bg-app-panel/90 p-2 text-app-muted shadow-sm backdrop-blur transition hover:rotate-3 hover:scale-105 hover:text-app-ink"
              aria-label="Close"
            >
              <X size={15} />
            </button>
            {children}
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
