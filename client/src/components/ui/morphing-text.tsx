import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'

import { cn } from '@/lib/utils'

interface MorphingTextProps {
  words: string[]
  className?: string
  interval?: number
}

export function MorphingText({
  words,
  className,
  interval = 2400,
}: MorphingTextProps) {
  const [index, setIndex] = useState(0)
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    if (reducedMotion || words.length < 2) return

    const timer = window.setInterval(() => {
      setIndex(current => (current + 1) % words.length)
    }, interval)

    return () => window.clearInterval(timer)
  }, [interval, reducedMotion, words.length])

  const word = words[index] ?? ''

  return (
    <span
      className={cn('relative block overflow-hidden', className)}
    >
      <span className="invisible block" aria-hidden="true">
        {words.reduce((longest, current) => (
          current.length > longest.length ? current : longest
        ), '')}
      </span>
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={word}
          className="absolute inset-0 block"
          initial={reducedMotion ? false : { opacity: 0, y: 22, filter: 'blur(10px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          exit={reducedMotion ? undefined : { opacity: 0, y: -22, filter: 'blur(10px)' }}
          transition={{ duration: reducedMotion ? 0 : 0.48, ease: [0.22, 1, 0.36, 1] }}
        >
          {word}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}
