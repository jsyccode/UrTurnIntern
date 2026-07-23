import {
  createContext,
  useContext,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react'
import { motion } from 'motion/react'

import { cn } from '@/lib/utils'

interface SidebarLinkDefinition {
  label: string
  href?: string
  icon: ReactNode
}

interface SidebarContextValue {
  open: boolean
  setOpen: Dispatch<SetStateAction<boolean>>
  animate: boolean
}

const SidebarContext = createContext<SidebarContextValue | undefined>(undefined)

function useSidebar() {
  const context = useContext(SidebarContext)
  if (!context) throw new Error('useSidebar must be used within Sidebar')
  return context
}

export function Sidebar({
  children,
  open: controlledOpen,
  setOpen: setControlledOpen,
  animate = true,
}: {
  children: ReactNode
  open?: boolean
  setOpen?: Dispatch<SetStateAction<boolean>>
  animate?: boolean
}) {
  const [internalOpen, setInternalOpen] = useState(false)
  const open = controlledOpen ?? internalOpen
  const setOpen = setControlledOpen ?? setInternalOpen

  return (
    <SidebarContext.Provider value={{ open, setOpen, animate }}>
      {children}
    </SidebarContext.Provider>
  )
}

export function DesktopSidebar({
  className,
  children,
  ...props
}: React.ComponentProps<typeof motion.div>) {
  const { open, setOpen, animate } = useSidebar()

  return (
    <motion.div
      className={cn(
        'hidden h-full w-[300px] shrink-0 flex-col bg-neutral-100 px-4 py-4 md:flex',
        className
      )}
      animate={{ width: animate ? (open ? '300px' : '60px') : '300px' }}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      {...props}
    >
      {children}
    </motion.div>
  )
}

export function SidebarLink({
  link,
  className,
  active = false,
  onClick,
}: {
  link: SidebarLinkDefinition
  className?: string
  active?: boolean
  onClick?: () => void | Promise<void>
}) {
  const { open, animate } = useSidebar()
  const linkClassName = cn(
    'group/sidebar flex w-full items-center justify-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors',
    active
      ? 'bg-app-deep text-white shadow-sm'
      : 'text-app-muted hover:bg-app-panel hover:text-app-ink',
    className
  )
  const content = (
    <>
      {link.icon}
      <SidebarLinkLabel open={open} animate={animate}>{link.label}</SidebarLinkLabel>
    </>
  )

  if (onClick || !link.href) {
    return (
      <button
        type="button"
        onClick={() => void onClick?.()}
        className={linkClassName}
        title={link.label}
        aria-label={link.label}
        aria-current={!onClick && active ? 'page' : undefined}
        aria-pressed={onClick ? active : undefined}
      >
        {content}
      </button>
    )
  }

  return (
    <a
      href={link.href}
      className={linkClassName}
      title={link.label}
      aria-label={link.label}
      aria-current={active ? 'page' : undefined}
    >
      {content}
    </a>
  )
}

function SidebarLinkLabel({
  open,
  animate,
  children,
}: {
  open: boolean
  animate: boolean
  children: ReactNode
}) {
  return (
    <motion.span
      animate={{
        display: animate ? (open ? 'inline-block' : 'none') : 'inline-block',
        opacity: animate ? (open ? 1 : 0) : 1,
      }}
      className="min-w-0 truncate whitespace-pre text-sm transition duration-150 group-hover/sidebar:translate-x-0.5"
    >
      {children}
    </motion.span>
  )
}

export function SidebarSectionLabel({ children }: { children: ReactNode }) {
  const { open, animate } = useSidebar()

  return (
    <motion.div
      animate={{
        opacity: animate ? (open ? 1 : 0) : 1,
        height: animate ? (open ? 24 : 8) : 24,
      }}
      className="overflow-hidden px-3 pt-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-app-faint"
    >
      {children}
    </motion.div>
  )
}
