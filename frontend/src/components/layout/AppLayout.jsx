import { Outlet } from 'react-router-dom'
import { useState } from 'react'
import { useAuth } from '../../context/useAuth'
import CartPanel from '../cart/CartPanel'
import Navbar from './Navbar'

export default function AppLayout() {
  const [cartOpen, setCartOpen] = useState(false)
  const { user } = useAuth()

  return (
    <div className="min-h-screen bg-cream text-ink">
      <Navbar onCartOpen={() => setCartOpen(true)} />
      <main>
        <Outlet />
      </main>
      {user && <CartPanel open={cartOpen} onClose={() => setCartOpen(false)} />}
    </div>
  )
}
