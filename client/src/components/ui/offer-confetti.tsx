import { useEffect } from 'react'
import { motion, useReducedMotion } from 'motion/react'

const COLORS = ['#6ee7b7', '#34d399', '#22d3ee', '#fbbf24', '#f472b6', '#c4b5fd']
const PARTICLES = Array.from({ length: 46 }, (_, index) => ({
  id: index,
  color: COLORS[index % COLORS.length],
  x: ((index * 83) % 760) - 380,
  drift: ((index * 47) % 150) - 75,
  delay: (index % 9) * 0.025,
  duration: 1.7 + (index % 7) * 0.08,
  rotation: 180 + (index % 8) * 70,
  width: 5 + (index % 4) * 2,
  height: index % 3 === 0 ? 5 : 10 + (index % 3) * 2,
}))

interface OfferConfettiProps {
  company?: string
  onComplete: () => void
}

export function OfferConfetti({ company, onComplete }: OfferConfettiProps) {
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    const timeout = window.setTimeout(onComplete, reducedMotion ? 900 : 2600)
    return () => window.clearTimeout(timeout)
  }, [onComplete, reducedMotion])

  return (
    <>
      <div className="pointer-events-none fixed inset-0 z-[80] overflow-hidden" aria-hidden="true">
        {!reducedMotion && PARTICLES.map((particle) => (
          <motion.span
            key={particle.id}
            className="absolute left-1/2 top-[30%] rounded-[2px] shadow-[0_0_8px_rgba(255,255,255,0.16)]"
            style={{
              width: particle.width,
              height: particle.height,
              backgroundColor: particle.color,
            }}
            initial={{ x: particle.drift, y: 0, rotate: 0, opacity: 0, scale: 0.6 }}
            animate={{
              x: [particle.drift, particle.x],
              y: [0, -120 - (particle.id % 5) * 14, 520],
              rotate: particle.rotation,
              opacity: [0, 1, 1, 0],
              scale: [0.6, 1, 0.85],
            }}
            transition={{
              duration: particle.duration,
              delay: particle.delay,
              ease: [0.2, 0.8, 0.25, 1],
              times: [0, 0.25, 1],
            }}
          />
        ))}
      </div>
      <p className="sr-only" role="status">
        {company ? `Congratulations on your offer from ${company}!` : 'Congratulations on your offer!'}
      </p>
    </>
  )
}
