import type { ReactNode } from 'react'

interface Props {
  title: string
  subtitle: string
  children: ReactNode
  footer?: ReactNode
}

export function AuthShell({ title, subtitle, children, footer }: Props) {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#f8f9fb',
        padding: '24px',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 380,
          background: 'white',
          padding: '32px 28px',
          borderRadius: 16,
          boxShadow: '0 1px 3px rgba(0,0,0,0.05), 0 10px 30px rgba(0,0,0,0.06)',
          border: '1px solid #eef0f3',
        }}
      >
        <div style={{ marginBottom: 24 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              marginBottom: 18,
            }}
          >
            <div
              style={{
                width: 10,
                height: 10,
                borderRadius: 999,
                background: '#10b981',
              }}
            />
            <span style={{ fontSize: 13, fontWeight: 600, color: '#0f172a' }}>
              InternshipTracker
            </span>
          </div>
          <h1
            style={{
              fontSize: 22,
              fontWeight: 600,
              color: '#0f172a',
              margin: 0,
              marginBottom: 4,
              letterSpacing: '-0.01em',
            }}
          >
            {title}
          </h1>
          <p style={{ fontSize: 13, color: '#64748b', margin: 0 }}>{subtitle}</p>
        </div>
        {children}
        {footer && (
          <div
            style={{
              marginTop: 20,
              paddingTop: 18,
              borderTop: '1px solid #f1f5f9',
              fontSize: 13,
              color: '#64748b',
              textAlign: 'center',
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}
