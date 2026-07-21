import type { ReactNode } from 'react'
import {
  BarChart3,
  Bell,
  Bot,
  CalendarDays,
  ClipboardList,
  EyeOff,
  LayoutDashboard,
  ListTodo,
  LogOut,
  MoreHorizontal,
} from 'lucide-react'

import {
  DesktopSidebar,
  Sidebar,
  SidebarLink,
  SidebarSectionLabel,
} from '@/components/ui/sidebar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'

interface Props {
  calendarOpen: boolean
  todayOpen: boolean
  userEmail: string
  onToggleCalendar: () => void
  onToggleToday: () => void
  onOpenAnalytics: () => void | Promise<void>
  onOpenResumes?: () => void
  onOpenAIBuilder?: () => void
  onOpenNotifications?: () => void
  notificationUnreadCount?: number
  onOpenGhosted: () => void
  onLogout: () => void | Promise<void>
}

export function BoardSidebar({
  calendarOpen,
  todayOpen,
  userEmail,
  onToggleCalendar,
  onToggleToday,
  onOpenAnalytics,
  onOpenResumes,
  onOpenAIBuilder,
  onOpenNotifications,
  notificationUnreadCount = 0,
  onOpenGhosted,
  onLogout,
}: Props) {
  const hasUnreadNotifications = notificationUnreadCount > 0
  return (
    <>
      <Sidebar>
        <DesktopSidebar className="border-r border-app-border bg-app-panel/72 px-2 py-3 backdrop-blur-xl">
          <div className="flex min-h-0 flex-1 flex-col">
            <SidebarSectionLabel>Workspace</SidebarSectionLabel>
            <SidebarLink active link={{ label: 'Board', icon: <LayoutDashboard size={17} className="shrink-0" /> }} />

            <SidebarSectionLabel>Panels</SidebarSectionLabel>
            <SidebarLink
              active={calendarOpen}
              onClick={onToggleCalendar}
              link={{ label: 'Calendar', icon: <CalendarDays size={17} className="shrink-0" /> }}
            />
            <SidebarLink
              active={todayOpen}
              onClick={onToggleToday}
              link={{ label: 'Today', icon: <ListTodo size={17} className="shrink-0" /> }}
            />

            <SidebarSectionLabel>Tools</SidebarSectionLabel>
            <SidebarLink
              onClick={onOpenAnalytics}
              link={{ label: 'Analytics', icon: <BarChart3 size={17} className="shrink-0" /> }}
            />
            <SidebarLink
              onClick={onOpenResumes}
              link={{ label: 'Resumes', icon: <ClipboardList size={17} className="shrink-0" /> }}
            />
            <SidebarLink
              onClick={onOpenAIBuilder}
              link={{ label: 'AI Builder', icon: <Bot size={17} className="shrink-0" /> }}
            />
            <SidebarLink
              onClick={onOpenNotifications}
              link={{
                label: 'Notifications',
                icon: (
                  <span className="relative inline-flex shrink-0">
                    <Bell size={17} className="shrink-0" />
                    {hasUnreadNotifications && (
                      <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-app-panel" />
                    )}
                  </span>
                ),
              }}
            />

            <SidebarSectionLabel>Archive</SidebarSectionLabel>
            <SidebarLink
              onClick={onOpenGhosted}
              link={{ label: 'Ghosted', icon: <EyeOff size={17} className="shrink-0" /> }}
            />

            <div className="mt-auto border-t border-app-border pt-2">
              <SidebarLink
                onClick={() => void onLogout()}
                link={{ label: userEmail, icon: <LogOut size={17} className="shrink-0" /> }}
                className="text-app-faint hover:bg-red-400/10 hover:text-red-600"
              />
            </div>
          </div>
        </DesktopSidebar>
      </Sidebar>

      <nav
        className="fixed inset-x-3 bottom-3 z-30 grid h-16 grid-cols-5 items-center rounded-2xl border border-app-border/90 bg-app-panel/92 px-2 shadow-[0_18px_60px_-20px_rgba(0,0,0,0.9)] backdrop-blur-2xl md:hidden"
        aria-label="Board navigation"
      >
        <MobileNavButton
          icon={<LayoutDashboard size={18} />}
          label="Board"
          active={!calendarOpen}
          onClick={calendarOpen ? onToggleCalendar : undefined}
        />
        <MobileNavButton
          icon={<ListTodo size={18} />}
          label="Today"
          active={todayOpen}
          onClick={onToggleToday}
        />
        <MobileNavButton
          icon={<CalendarDays size={18} />}
          label="Calendar"
          active={calendarOpen}
          onClick={onToggleCalendar}
        />
        <MobileNavButton
          icon={<BarChart3 size={18} />}
          label="Analytics"
          onClick={onOpenAnalytics}
        />
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                className="h-auto w-auto flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-[10px] font-medium text-app-muted transition hover:bg-app-soft hover:text-app-ink"
              />
            }
          >
            <span className="relative inline-flex shrink-0">
              <MoreHorizontal size={18} />
              {hasUnreadNotifications && (
                <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-app-panel" />
              )}
            </span>
            <span>More</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            side="top"
            sideOffset={12}
            className="w-52 rounded-xl border border-app-border bg-app-panel p-1.5 shadow-2xl"
          >
            <DropdownMenuItem onClick={() => void onOpenResumes?.()} className="gap-2 px-2.5 py-2 text-xs">
              <ClipboardList size={15} />
              Resumes
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => void onOpenAIBuilder?.()} className="gap-2 px-2.5 py-2 text-xs">
              <Bot size={15} />
              AI Builder
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => void onOpenNotifications?.()} className="gap-2 px-2.5 py-2 text-xs">
              <span className="relative inline-flex shrink-0">
                <Bell size={15} />
                {hasUnreadNotifications && (
                  <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-red-500" />
                )}
              </span>
              Notifications
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onOpenGhosted} className="gap-2 px-2.5 py-2 text-xs">
              <EyeOff size={15} />
              Ghosted applications
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </nav>
    </>
  )
}

function MobileNavButton({
  icon,
  label,
  active = false,
  onClick,
}: {
  icon: ReactNode
  label: string
  active?: boolean
  onClick?: () => void | Promise<void>
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={() => void onClick?.()}
      title={label}
      className={`h-auto w-auto flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-[10px] font-medium transition ${
        active
          ? 'bg-app-deep text-white shadow-inner'
          : 'text-app-muted hover:bg-app-soft hover:text-app-ink'
      }`}
    >
      {icon}
      <span className="truncate">{label}</span>
    </Button>
  )
}
