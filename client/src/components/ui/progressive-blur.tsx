import type { CSSProperties } from 'react'

import { cn } from '@/lib/utils'

interface ProgressiveBlurProps {
  className?: string
  direction?: 'top' | 'bottom'
  height?: number
  blur?: number
}

export function ProgressiveBlur({
  className,
  direction = 'bottom',
  height = 56,
  blur = 12,
}: ProgressiveBlurProps) {
  const layers = 5

  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-x-0 z-10 overflow-hidden',
        direction === 'bottom' ? 'bottom-0' : 'top-0',
        className,
      )}
      style={{ height }}
    >
      {Array.from({ length: layers }, (_, index) => {
        const start = (index / layers) * 100
        const end = ((index + 2) / layers) * 100
        const maskDirection = direction === 'bottom' ? 'to bottom' : 'to top'

        return (
          <div
            key={index}
            className="absolute inset-0"
            style={{
              backdropFilter: `blur(${((index + 1) / layers) * blur}px)`,
              WebkitBackdropFilter: `blur(${((index + 1) / layers) * blur}px)`,
              maskImage: `linear-gradient(${maskDirection}, transparent ${start}%, black ${end}%)`,
              WebkitMaskImage: `linear-gradient(${maskDirection}, transparent ${start}%, black ${end}%)`,
            } as CSSProperties}
          />
        )
      })}
      <div
        className={cn(
          'absolute inset-0',
          direction === 'bottom'
            ? 'bg-gradient-to-b from-transparent via-app-panel/55 to-app-panel'
            : 'bg-gradient-to-t from-transparent via-app-panel/55 to-app-panel',
        )}
      />
    </div>
  )
}
