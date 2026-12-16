import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { rememberInviteFromUrl } from './pages/FamilySetup'
import { applyTheme, currentTheme } from './lib/theme'

rememberInviteFromUrl()
applyTheme(currentTheme())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
