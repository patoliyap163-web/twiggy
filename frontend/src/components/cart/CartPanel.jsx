import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useCart } from '../../context/useCart'
import { useToast } from '../../context/useToast'
import { cartService } from '../../services/cartService'
import { getCartErrorMessage } from '../../utils/cartError'

export default function CartPanel({ open, onClose }) {
  const { cart, error, loading, refreshCart, setCart } = useCart()
  const [busyId, setBusyId] = useState('')
  const showToast = useToast()

  if (!open) return null

  const update = async (request, itemId, successMessage) => {
    setBusyId(itemId)
    try {
      const { data } = await request()
      setCart(data)
      showToast(successMessage)
    } catch (requestError) {
      showToast(
        getCartErrorMessage(requestError),
        'error',
      )
      await refreshCart().catch(() => {})
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        className="absolute inset-0 bg-ink/35"
        onClick={onClose}
        aria-label="Close cart panel"
      />
      <aside className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-cream shadow-2xl">
        <header className="flex items-center justify-between border-b border-[#e7ece8] px-5 py-4">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-forest" />
            <h2 className="text-lg font-bold">Your cart</h2>
            <span className="rounded-full bg-sage px-2 py-0.5 text-xs font-bold">
              {cart?.items?.reduce((total, item) => total + item.quantity, 0) || 0}
            </span>
          </div>
          <button type="button" onClick={onClose} aria-label="Close cart">
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {error && (
            <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </p>
          )}
          {loading && <p className="text-sm text-[#718078]">Refreshing cart…</p>}
          {!cart?.items?.length && !loading && (
            <p className="rounded-2xl bg-white p-5 text-sm text-[#718078]">
              Your cart is empty.
            </p>
          )}
          {cart?.restaurants?.map((restaurant) => (
            <section key={restaurant.restaurant_id} className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold">{restaurant.restaurant_name}</h3>
                  <p className={`text-xs font-semibold ${restaurant.is_open ? 'text-forest' : 'text-red-700'}`}>
                    {restaurant.is_open ? 'Open' : 'Closed — checkout unavailable'}
                  </p>
                </div>
                <span className="text-sm font-bold">₹{restaurant.subtotal}</span>
              </div>
              {restaurant.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 rounded-2xl bg-white p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{item.dish_name}</p>
                    <p className="text-xs text-[#718078]">
                      {item.quantity} × ₹{item.unit_price} · ₹{item.subtotal}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={busyId === item.id || item.quantity <= 1}
                      onClick={() => update(() => cartService.update(item.id, item.quantity - 1), item.id, 'Cart quantity updated.')}
                      aria-label={`Decrease ${item.dish_name} quantity`}
                      className="rounded-full p-1 disabled:opacity-40"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => update(() => cartService.update(item.id, item.quantity + 1), item.id, 'Cart quantity updated.')}
                      aria-label={`Increase ${item.dish_name} quantity`}
                      className="rounded-full p-1 disabled:opacity-40"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => update(() => cartService.remove(item.id), item.id, `${item.dish_name} removed from your cart.`)}
                      aria-label={`Remove ${item.dish_name}`}
                      className="rounded-full p-1 text-red-700 disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </section>
          ))}
        </div>
        <footer className="border-t border-[#e7ece8] bg-white p-5">
          <div className="mb-4 flex justify-between text-sm">
            <span className="text-[#718078]">Combined subtotal</span>
            <span className="font-bold">₹{cart?.subtotal || 0}</span>
          </div>
          <Link
            to="/cart"
            onClick={onClose}
            className="block rounded-full bg-forest px-5 py-3 text-center text-sm font-bold text-white"
          >
            Review cart and checkout
          </Link>
        </footer>
      </aside>
    </div>
  )
}
