import { motion, useReducedMotion } from 'motion/react'

import { cn } from '@/lib/utils'
import { NumberTicker } from '@/components/ui/number-ticker'

interface AnimatedCircularProgressProps {
  value: number
  size?: number
  strokeWidth?: number
  className?: string
}

export function AnimatedCircularProgress({
  value,
  size = 104,
  strokeWidth = 8,
  className,
}: AnimatedCircularProgressProps) {
  const reducedMotion = useReducedMotion()
  const normalizedValue = Math.min(100, Math.max(0, value))
  const radius = (size - strokeWidth) / 2
  const circumference = radius * 2 * Math.PI
  const offset = circumference - (normalizedValue / 100) * circumference

  return (
    <div
      className={cn('relative grid shrink-0 place-items-center', className)}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${Math.round(normalizedValue)} percent application fit`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--app-progress-track)"
          strokeWidth={strokeWidth}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="url(#fit-progress-gradient)"
          strokeLinecap="round"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          initial={reducedMotion ? false : { strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: offset }}
          transition={{ duration: reducedMotion ? 0 : 0.9, ease: 'easeOut' }}
        />
        <defs>
          <linearGradient id="fit-progress-gradient" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#6ee7b7" />
            <stop offset="100%" stopColor="#22d3ee" />
          </linearGradient>
        </defs>
      </svg>
      <span className="absolute flex items-baseline text-app-ink">
        <NumberTicker
          value={Math.round(normalizedValue)}
          className="text-2xl font-bold tracking-tight text-app-ink"
        />
        <span className="text-xs font-semibold text-app-muted">%</span>
      </span>
    </div>
  )
}
