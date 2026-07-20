import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist/index.css'
import '@fontsource-variable/fraunces/index.css'
import './index.css'
import App from './App.tsx'
import { ToastProvider } from '@/components/Toast'
import { ThemeProvider } from '@/components/theme/ThemeProvider'
import { initializeTheme } from '@/components/theme/theme'

initializeTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <ToastProvider>
        <App />
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>,
)
