import { cn } from '@/lib/utils'
import mascot from '@/assets/mascot-face.png'

interface AppLogoProps {
  size?: number
  className?: string
}

export function AppLogo({ size = 32, className }: AppLogoProps) {
  return (
    <img
      src={mascot}
      alt="InternshipTracker mascot"
      width={size}
      height={size}
      className={cn(
        'inline-block shrink-0 rounded-full object-cover shadow-[0_8px_22px_-12px_rgba(var(--app-accent-rgb),0.9)] ring-1 ring-white/10',
        className,
      )}
      style={{ width: size, height: size }}
    />
  )
}
