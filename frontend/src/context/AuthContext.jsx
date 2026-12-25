import { useEffect, useMemo, useState } from 'react'
import { authService } from '../services/authService'
import { AuthContext } from './AuthContextState'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    const handleUnauthorized = () => {
      if (!active) return
      localStorage.removeItem('twiggy_access_token')
      setUser(null)
      setLoading(false)
    }
    window.addEventListener('twiggy:unauthorized', handleUnauthorized)
    const token = localStorage.getItem('twiggy_access_token')
    if (!token) {
      Promise.resolve().then(() => {
        if (active) setLoading(false)
      })
      return
    }
    authService
      .getProfile()
      .then(({ data }) => {
        if (active) setUser(data)
      })
      .catch(() => {
        localStorage.removeItem('twiggy_access_token')
        if (active) setUser(null)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
      window.removeEventListener('twiggy:unauthorized', handleUnauthorized)
    }
  }, [])

  const completeAuth = (data) => {
    localStorage.setItem('twiggy_access_token', data.access_token)
    setUser(data.user)
  }

  const login = async (payload) => {
    const { data } = await authService.login(payload)
    completeAuth(data)
    return data
  }

  const signup = async (payload) => {
    const { data } = await authService.signup(payload)
    completeAuth(data)
    return data
  }

  const logout = () => {
    localStorage.removeItem('twiggy_access_token')
    setUser(null)
  }

  const refreshUser = async () => {
    const { data } = await authService.getProfile()
    setUser(data)
  }

  const value = useMemo(
    () => ({ user, loading, login, signup, logout, refreshUser }),
    [user, loading],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

