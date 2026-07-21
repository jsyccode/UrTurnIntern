import { useTheme } from './useTheme'
import { AnimatedThemeToggler } from '@/components/ui/animated-theme-toggler'
import { cn } from '@/lib/utils'

export function ThemeSwitcher({
  className,
  showLabel = false,
}: {
  className?: string
  showLabel?: boolean
}) {
  const { resolvedTheme, setTheme } = useTheme()

  return (
    <AnimatedThemeToggler
      theme={resolvedTheme}
      onThemeChange={setTheme}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xl border border-app-border bg-app-panel/80 p-2 text-app-muted shadow-sm backdrop-blur transition hover:bg-app-soft hover:text-app-ink',
        showLabel && 'px-3',
        className,
      )}
    >
      {showLabel && <span className="text-xs font-medium">Theme</span>}
    </AnimatedThemeToggler>
  )
}
