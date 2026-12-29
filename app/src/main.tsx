import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if (new URLSearchParams(window.location.search).has('parity')) {
  void import('./lib/parity').then((p) => p.installParityHook())
}
