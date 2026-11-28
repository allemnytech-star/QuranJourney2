import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import { isProduction } from './lib/applicationMode'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

if (import.meta.env.PROD && isProduction && 'serviceWorker' in navigator) {
  const worker = new URL(`${import.meta.env.BASE_URL}offline-learning.js`, window.location.href)
  if (worker.origin === location.origin) {
    window.addEventListener('load', () => {
      void navigator.serviceWorker.register(worker).catch(() => {})
    }, { once: true })
  }
}
