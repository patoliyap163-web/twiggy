import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from './useAuth'
import { CartContext } from './CartContextState'
import { cartService } from '../services/cartService'

export function CartProvider({ children }) {
  const { user } = useAuth()
  const [storedCart, setStoredCart] = useState(null)
  const [cartOwnerId, setCartOwnerId] = useState(null)
  const [error, setError] = useState('')
  const [errorOwnerId, setErrorOwnerId] = useState(null)
  const cart = user?.id === cartOwnerId ? storedCart : null
  const currentError = user?.id === errorOwnerId ? error : ''
  const loading = Boolean(user) && cart === null && !currentError

  const setCart = useCallback((value) => {
    setStoredCart(value)
    setCartOwnerId(user?.id || null)
    setError('')
    setErrorOwnerId(null)
  }, [user])

  const refreshCart = useCallback(async () => {
    if (!user) return null
    try {
      const { data } = await cartService.get()
      setStoredCart(data)
      setCartOwnerId(user.id)
      setError('')
      setErrorOwnerId(null)
      return data
    } catch (requestError) {
      const message =
        requestError.response?.data?.detail || 'Unable to load your cart.'
      setError(message)
      setErrorOwnerId(user.id)
      throw requestError
    }
  }, [user])

  useEffect(() => {
    if (!user) return undefined
    let active = true
    cartService.get()
      .then(({ data }) => {
        if (!active) return
        setStoredCart(data)
        setCartOwnerId(user.id)
        setError('')
        setErrorOwnerId(null)
      })
      .catch((requestError) => {
        if (!active) return
        setError(
          requestError.response?.data?.detail || 'Unable to load your cart.',
        )
        setErrorOwnerId(user.id)
      })
    return () => {
      active = false
    }
  }, [user])

  const value = useMemo(
    () => ({ cart, loading, error: currentError, refreshCart, setCart }),
    [cart, loading, currentError, refreshCart, setCart],
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}
