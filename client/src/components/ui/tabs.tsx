import { motion } from "motion/react"

import { cn } from "@/lib/utils"

export type AnimatedTab<T extends string> = {
  label: string
  value: T
}

interface AnimatedTabsProps<T extends string> {
  tabs: AnimatedTab<T>[]
  value: T
  onValueChange: (value: T) => void
  className?: string
}

export function AnimatedTabs<T extends string>({
  tabs,
  value,
  onValueChange,
  className,
}: AnimatedTabsProps<T>) {
  return (
    <div
      className={cn(
        "inline-flex rounded-xl border border-app-border bg-app-soft/80 p-1",
        className
      )}
    >
      {tabs.map((tab) => {
        const active = tab.value === value
        return (
          <button
            key={tab.value}
            type="button"
            onClick={() => onValueChange(tab.value)}
            className={cn(
              "relative min-w-24 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
              active ? "text-app-ink" : "text-app-muted hover:text-app-ink"
            )}
          >
            {active && (
              <motion.span
                layoutId="application-details-active-tab"
                className="absolute inset-0 rounded-lg bg-app-soft shadow-[0_6px_18px_-10px_rgba(0,0,0,0.9)] ring-1 ring-app-border"
                transition={{ type: "spring", bounce: 0.2, duration: 0.5 }}
              />
            )}
            <span className="relative z-10">{tab.label}</span>
          </button>
        )
      })}
    </div>
  )
}
