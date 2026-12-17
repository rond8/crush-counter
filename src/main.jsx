import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import { ThemeProvider } from './context/ThemeContext.jsx'
import './index.css'

// Shim IAB TCF API for embedded widgets (e.g. Audiomack player)
if (typeof window !== 'undefined' && !window.__tcfapi) {
  window.__tcfapi = function (command, version, callback) {
    if (typeof callback === 'function') {
      try {
        callback({ cmpLoaded: true, gdprApplies: false }, true)
      } catch {
        // Ignore embed callback errors
      }
    }
  }
}

// Cache the app shell so the Games Hall can open without a network connection.
// Development keeps the normal Vite reload behaviour.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((error) => {
      console.warn('Offline cache registration failed:', error)
    })
  })
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  </React.StrictMode>
)
