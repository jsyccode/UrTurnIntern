import { cn } from '@/lib/utils'

interface AppLogoProps {
  size?: number
  className?: string
}

export function AppLogo({ size = 32, className }: AppLogoProps) {
  return (
    <span
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-[30%] bg-app-deep text-emerald-300 shadow-[0_8px_22px_-12px_rgba(5,150,105,0.9)] ring-1 ring-white/10',
        className,
      )}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        width={size * 0.66}
        height={size * 0.66}
        viewBox="0 0 32 32"
        fill="none"
      >
        <path
          d="M6.5 23.5 13 17l5 3 7.5-10"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="6.5" cy="23.5" r="2.5" fill="currentColor" />
        <circle cx="13" cy="17" r="2.5" fill="currentColor" />
        <circle cx="18" cy="20" r="2.5" fill="currentColor" />
        <path
          d="M20.5 9.5h5.5V15"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  )
}
