import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

const url = new URL(window.location.href)
if (url.searchParams.get('mode') === 'resetPassword' && url.searchParams.has('oobCode')) {
  const actionParams = new URLSearchParams(url.searchParams)
  url.search = ''
  url.hash = `/reset-password?${actionParams.toString()}`
  window.history.replaceState(null, '', url)
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
