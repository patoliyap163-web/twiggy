import { Menu, ShoppingBag, UserRound, X } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '../../context/useAuth'
import { useCart } from '../../context/useCart'
import Logo from './Logo'

const navClass = ({ isActive }) =>
  `text-sm font-semibold transition ${isActive ? 'text-forest' : 'text-[#65766f] hover:text-forest'}`

export default function Navbar({ onCartOpen }) {
  const [open, setOpen] = useState(false)
  const { user } = useAuth()
  const { cart } = useCart()
  const cartCount = cart?.items?.reduce((total, item) => total + item.quantity, 0) || 0

  return (
    <header className="sticky top-0 z-40 border-b border-[#e7ece8] bg-cream/95 backdrop-blur">
      <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-5 lg:px-8">
        <Logo />
        <nav className="hidden items-center gap-8 md:flex">
          <NavLink to="/" className={navClass}>Discover</NavLink>
          {user && <NavLink to="/chat" className={navClass}>Genie Chat</NavLink>}
          {user && <NavLink to="/orders" className={navClass}>Orders</NavLink>}
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          {user ? (
            <>
              <button type="button" onClick={onCartOpen} className="relative grid h-11 w-11 place-items-center rounded-full border border-[#d9e1dc] bg-white text-forest" aria-label={`Open cart, ${cartCount} items`}>
                <ShoppingBag className="h-5 w-5" />
                {cartCount > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-orange px-1 text-[10px] font-bold text-white">{cartCount}</span>}
              </button>
              <Link to="/profile" className="grid h-11 w-11 place-items-center rounded-full bg-sage text-forest" aria-label="Profile">
                <UserRound className="h-5 w-5" />
              </Link>
            </>
          ) : (
            <>
              <Link to="/login" className="px-4 py-2 text-sm font-semibold text-forest">Log in</Link>
              <Link to="/signup" className="rounded-full bg-forest px-5 py-3 text-sm font-semibold text-white">Sign up</Link>
            </>
          )}
        </div>
        <button type="button" className="grid h-11 w-11 place-items-center rounded-full border border-[#d9e1dc] bg-white md:hidden" onClick={() => setOpen((value) => !value)} aria-label="Toggle menu">
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      {open && (
        <nav className="border-t border-[#e7ece8] bg-white px-5 py-5 md:hidden">
          <div className="mx-auto flex max-w-7xl flex-col gap-4">
            <NavLink to="/" onClick={() => setOpen(false)} className={navClass}>Discover</NavLink>
            {user && <NavLink to="/chat" onClick={() => setOpen(false)} className={navClass}>Genie Chat</NavLink>}
            {user && <NavLink to="/orders" onClick={() => setOpen(false)} className={navClass}>Orders</NavLink>}
            {user && <button type="button" onClick={() => { onCartOpen?.(); setOpen(false) }} className="text-left text-sm font-semibold text-[#65766f]">Cart ({cartCount})</button>}
            {user && <NavLink to="/profile" onClick={() => setOpen(false)} className={navClass}>Profile</NavLink>}
            {!user && <NavLink to="/login" onClick={() => setOpen(false)} className={navClass}>Log in</NavLink>}
          </div>
        </nav>
      )}
    </header>
  )
}
