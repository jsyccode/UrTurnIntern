import { useEffect, useRef, useState } from 'react'
import { BarChart3, Bell, FileText, LogOut, Sparkles, User } from 'lucide-react'

interface Props {
  userEmail: string
  onLogout: () => void | Promise<void>
  onAnalyticsClick: () => void
  onResumesClick: () => void
  onAIBuilderClick: () => void
  onNotificationsClick: () => void
}

// Left-edge navigation rail: a fixed ~56px strip so the board area never
// resizes based on rail content. Global-page destinations live here as
// direct-navigate icon buttons; the account icon is the one true flyout
// (a small popover), since email + sign out isn't a page to navigate to.
export function NavRail({
  userEmail,
  onLogout,
  onAnalyticsClick,
  onResumesClick,
  onAIBuilderClick,
  onNotificationsClick,
}: Props) {
  const [showAccountMenu, setShowAccountMenu] = useState(false)
  const accountMenuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!showAccountMenu) return

    function handlePointerDown(event: PointerEvent) {
      if (!accountMenuRef.current?.contains(event.target as Node)) {
        setShowAccountMenu(false)
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [showAccountMenu])

  return (
    <nav className="w-14 shrink-0 bg-white border-r border-gray-100 flex flex-col items-center py-3">
      <div
        className="w-8 h-8 rounded-lg bg-emerald-500 flex items-center justify-center text-white text-xs font-bold"
        title="InternshipTracker"
      >
        IT
      </div>

      <div className="mt-4 flex flex-1 flex-col items-center gap-1">
        <RailButton icon={BarChart3} label="Analytics" onClick={onAnalyticsClick} />
        <RailButton icon={FileText} label="Resumes" onClick={onResumesClick} />
        <RailButton icon={Sparkles} label="Resume fit analysis" onClick={onAIBuilderClick} />
        <RailButton icon={Bell} label="Notifications" onClick={onNotificationsClick} />
      </div>

      <div ref={accountMenuRef} className="relative">
        {showAccountMenu && (
          <div className="absolute bottom-0 left-full ml-2 w-56 rounded-xl border border-gray-200 bg-white p-3 shadow-lg z-30">
            <p className="truncate text-xs text-gray-500" title={userEmail}>
              {userEmail}
            </p>
            <button
              type="button"
              onClick={() => {
                setShowAccountMenu(false)
                void onLogout()
              }}
              className="mt-2 flex w-full items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        )}
        <RailButton
          icon={User}
          label="Account"
          onClick={() => setShowAccountMenu((prev) => !prev)}
          active={showAccountMenu}
        />
      </div>
    </nav>
  )
}

function RailButton({
  icon: Icon,
  label,
  onClick,
  active,
}: {
  icon: typeof BarChart3
  label: string
  onClick: () => void
  active?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`flex h-10 w-10 items-center justify-center rounded-lg transition-colors ${
        active ? 'bg-blue-50 text-blue-700' : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900'
      }`}
    >
      <Icon className="h-5 w-5" />
    </button>
  )
}
