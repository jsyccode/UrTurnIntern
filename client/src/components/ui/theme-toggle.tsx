import { useState } from "react"
import { Moon, Sun } from "lucide-react"

import { Button } from "@/components/ui/button"
import { getTheme, toggleTheme, type Theme } from "@/lib/theme"
import { cn } from "@/lib/utils"

function ThemeToggle({ className }: { className?: string }) {
  // The inline script in index.html sets the `dark` class on <html> before
  // React mounts, so a lazy initializer can read the real DOM state
  // directly instead of assuming 'light' and correcting in an effect.
  const [theme, setThemeState] = useState<Theme>(() => getTheme())

  const isDark = theme === "dark"

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      // Button's "icon" size is 32px; bump to a 44px hit area for touch targets.
      className={cn("size-11", className)}
      aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      onClick={() => setThemeState(toggleTheme())}
    >
      {isDark ? <Moon /> : <Sun />}
    </Button>
  )
}

export { ThemeToggle }
