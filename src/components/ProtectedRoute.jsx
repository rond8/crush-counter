import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useOnlineStatus } from '../lib/useOnlineStatus'
import LoadingScreen from './LoadingScreen'

export default function ProtectedRoute({ children, allowOffline = false }) {
  const { session, loading, isVerified } = useAuth()
  const isOnline = useOnlineStatus()

  if (loading) return <LoadingScreen />

  // Offline mode is intentionally limited to the arcade. The game routes opt
  // into this so the app shell can open without waiting for a profile fetch.
  if (!isOnline && allowOffline) return children

  if (!session) return <Navigate to="/login" replace />

  // If email is not verified, force them to the OTP page
  if (!isVerified) {
    return <Navigate to="/verify-otp" replace state={{ email: session.user.email }} />
  }

  return children
}
