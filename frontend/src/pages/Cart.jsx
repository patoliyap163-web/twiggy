import { Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import Button from '../components/common/Button'
import Card from '../components/common/Card'
import ErrorState from '../components/common/ErrorState'
import LoadingState from '../components/common/LoadingState'
import { useAuth } from '../context/useAuth'
import { useCart } from '../context/useCart'
import { useToast } from '../context/useToast'
import { cartService } from '../services/cartService'
import { orderService } from '../services/orderService'
import { getCartErrorMessage } from '../utils/cartError'

export default function Cart() {
  const { user } = useAuth()
  const { cart, loading, error, refreshCart, setCart } = useCart()
  const showToast = useToast()
  const [busyId, setBusyId] = useState('')
  const [message, setMessage] = useState('')
  const [preview, setPreview] = useState(null)
  const [deliveryAddress, setDeliveryAddress] = useState(user?.address || '')
  const [budgetConfirmed, setBudgetConfirmed] = useState(false)
  const [placedOrder, setPlacedOrder] = useState(null)

  const mutateCart = async (item, request, successMessage) => {
    setPreview(null)
    setBudgetConfirmed(false)
    setBusyId(item.id)
    setMessage('')
    try {
      const { data } = await request()
      setCart(data)
      showToast(successMessage)
    } catch (requestError) {
      showToast(getCartErrorMessage(requestError), 'error')
      await refreshCart().catch(() => {})
    } finally {
      setBusyId('')
    }
  }

  const checkoutPreview = async (event) => {
    event.preventDefault()
    setBusyId('preview')
    setMessage('')
    setPlacedOrder(null)
    setBudgetConfirmed(false)
    try {
      const { data } = await orderService.preview({
        delivery_address: deliveryAddress.trim(),
      })
      setPreview(data)
    } catch (requestError) {
      setMessage(requestError.response?.data?.detail || 'Unable to preview checkout.')
    } finally {
      setBusyId('')
    }
  }

  const placeOrder = async () => {
    if (!preview?.confirmation_id) {
      setMessage('Create a fresh checkout preview before placing your order.')
      return
    }
    setBusyId('place')
    setMessage('')
    try {
      const currentCart = await refreshCart()
      const closedRestaurant = preview.restaurants?.find(
        (restaurant) =>
          !currentCart?.restaurants?.find(
            (current) => current.restaurant_id === restaurant.restaurant_id,
          )?.is_open,
      )
      if (closedRestaurant) {
        setPreview(null)
        setMessage(`${closedRestaurant.restaurant_name} is now closed. Review your cart before checking out again.`)
        return
      }
      const { data } = await orderService.place({
        confirmation_id: preview.confirmation_id,
        confirmed: true,
        budget_confirmed: budgetConfirmed,
      })
      setPlacedOrder(data)
      setPreview(null)
      setBudgetConfirmed(false)
      await refreshCart()
    } catch (requestError) {
      setMessage(requestError.response?.data?.detail || 'Unable to place your order.')
      await refreshCart().catch(() => {})
    } finally {
      setBusyId('')
    }
  }

  if (loading && !cart) return <LoadingState label="Loading your cart..." />
  if (error && !cart) {
    return <div className="mx-auto max-w-5xl px-5 py-10"><ErrorState message={error} onRetry={refreshCart} /></div>
  }

  const overBudget = Boolean(preview?.budget_confirmation_required)
  const budgetThreshold = preview?.budget_confirmation_threshold ?? 2000
  const restaurantsOpen = preview?.restaurants?.every((restaurant) => {
    const current = cart?.restaurants?.find((group) => group.restaurant_id === restaurant.restaurant_id)
    return current?.is_open
  }) ?? true

  return (
    <div className="mx-auto max-w-6xl px-5 py-10 lg:px-8">
      <div className="mb-8">
        <p className="text-sm font-bold text-orange">Your bag</p>
        <h1 className="mt-1 text-3xl font-bold">Cart</h1>
      </div>
      {message && <p role="alert" className="mb-5 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{message}</p>}
      {placedOrder && (
        <Card className="mb-6 flex flex-wrap items-center justify-between gap-4 border border-emerald-200 p-5">
          <div>
            <p className="font-bold text-forest">Order placed successfully</p>
            <p className="mt-1 break-all font-mono text-xs text-[#718078]">{placedOrder.id}</p>
          </div>
          <Link to="/orders" className="rounded-full bg-forest px-5 py-3 text-sm font-bold text-white">Track order</Link>
        </Card>
      )}
      {!cart?.items?.length ? (
        <Card className="px-6 py-16 text-center">
          <ShoppingBag className="mx-auto h-9 w-9 text-forest" />
          <h2 className="mt-4 text-xl font-bold">Your cart is empty</h2>
          <p className="mt-2 text-sm text-[#718078]">Explore restaurants and add dishes from any restaurants.</p>
          <Link to="/" className="mt-6 inline-flex rounded-full bg-forest px-5 py-3 text-sm font-bold text-white">Explore restaurants</Link>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
          <div className="space-y-5">
            {cart.restaurants?.map((restaurant) => (
              <Card key={restaurant.restaurant_id} className="p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold">{restaurant.restaurant_name}</h2>
                    <p className={`mt-1 text-xs font-semibold ${restaurant.is_open ? 'text-forest' : 'text-red-700'}`}>
                      {restaurant.is_open ? 'Open and accepting orders' : `Closed — listed hours: ${restaurant.open_hours || 'see restaurant details'}`}
                    </p>
                  </div>
                  <span className="text-sm font-bold">Restaurant subtotal · ₹{restaurant.subtotal}</span>
                </div>
                <div className="space-y-3">
                  {restaurant.items.map((item) => (
                    <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-cream p-4">
                      <div>
                        <h3 className="font-bold">{item.dish_name}</h3>
                        <p className="mt-1 text-sm text-[#718078]">₹{item.unit_price} each · line total ₹{item.subtotal}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button type="button" disabled={busyId === item.id || item.quantity <= 1} onClick={() => mutateCart(item, () => cartService.update(item.id, item.quantity - 1), 'Cart quantity updated.')} className="grid h-9 w-9 place-items-center rounded-full border border-[#d9e1dc] disabled:opacity-40" aria-label={`Decrease ${item.dish_name} quantity`}><Minus className="h-4 w-4" /></button>
                        <span className="w-8 text-center text-sm font-bold">{item.quantity}</span>
                        <button type="button" disabled={busyId === item.id} onClick={() => mutateCart(item, () => cartService.update(item.id, item.quantity + 1), 'Cart quantity updated.')} className="grid h-9 w-9 place-items-center rounded-full border border-[#d9e1dc] disabled:opacity-40" aria-label={`Increase ${item.dish_name} quantity`}><Plus className="h-4 w-4" /></button>
                        <button type="button" disabled={busyId === item.id} onClick={() => mutateCart(item, () => cartService.remove(item.id), `${item.dish_name} removed from your cart.`)} className="ml-1 grid h-9 w-9 place-items-center rounded-full text-red-600 disabled:opacity-40" aria-label={`Remove ${item.dish_name}`}><Trash2 className="h-4 w-4" /></button>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            ))}
          </div>

          <Card className="h-fit p-6">
            <h2 className="text-lg font-bold">Checkout</h2>
            <form onSubmit={checkoutPreview}>
              <label htmlFor="delivery-address" className="mt-4 block text-sm font-semibold">
                Delivery address
                <textarea
                  id="delivery-address"
                  required
                  maxLength={500}
                  value={deliveryAddress}
                  onChange={(event) => {
                    setDeliveryAddress(event.target.value)
                    setPreview(null)
                    setBudgetConfirmed(false)
                  }}
                  className="mt-2 min-h-24 w-full rounded-2xl border border-[#d9e1dc] bg-white p-3 text-sm outline-none focus:border-forest"
                />
              </label>
              <div className="mt-5 flex justify-between text-sm">
                <span className="text-[#718078]">Combined subtotal</span>
                <span className="font-bold">₹{cart.subtotal}</span>
              </div>
              <Button type="submit" className="mt-5 w-full" disabled={busyId === 'preview'}>
                {busyId === 'preview' ? 'Preparing preview…' : 'Preview checkout'}
              </Button>
            </form>

            {preview && (
              <div className="mt-5 space-y-4 rounded-2xl bg-sage/60 p-4 text-sm">
                <div>
                  <p className="font-bold text-forest">Backend checkout preview</p>
                  <p className="mt-1 text-xs text-[#718078]">Prices and availability were recalculated by the server.</p>
                </div>
                {preview.restaurants?.map((restaurant) => (
                  <section key={restaurant.restaurant_id} className="border-t border-forest/10 pt-3">
                    <p className="font-bold">{restaurant.restaurant_name}</p>
                    <ul className="mt-1 space-y-1 text-xs text-[#53635b]">
                      {restaurant.items.map((item) => (
                        <li key={item.dish_id}>{item.quantity} × {item.dish_name} · ₹{item.subtotal}</li>
                      ))}
                    </ul>
                    <div className="mt-2 flex justify-between text-xs">
                      <span>Restaurant subtotal</span><span>₹{restaurant.item_subtotal}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span>Delivery fee</span><span>₹{restaurant.delivery_fee}</span>
                    </div>
                  </section>
                ))}
                <div className="border-t border-forest/20 pt-3">
                  <div className="flex justify-between"><span>Combined subtotal</span><span>₹{preview.item_subtotal}</span></div>
                  <div className="mt-1 flex justify-between"><span>Delivery fees</span><span>₹{preview.delivery_fee}</span></div>
                  <div className="mt-2 flex justify-between font-bold"><span>Final total</span><span>₹{preview.final_total}</span></div>
                  <p className="mt-2 text-xs text-[#718078]">{preview.delivery_address}</p>
                </div>
                {overBudget && (
                  <label className="flex gap-2 rounded-xl bg-orange/10 p-3 text-xs text-ink">
                    <input type="checkbox" checked={budgetConfirmed} onChange={(event) => setBudgetConfirmed(event.target.checked)} />
                    <span>I understand this total exceeds ₹{budgetThreshold} and explicitly want to continue.</span>
                  </label>
                )}
                {!restaurantsOpen && <p role="alert" className="text-xs font-semibold text-red-700">A restaurant has closed since the cart was loaded. Refresh your cart before placing.</p>}
                <Button
                  type="button"
                  className="w-full"
                  disabled={busyId === 'place' || !preview.confirmation_id || !restaurantsOpen || (overBudget && !budgetConfirmed)}
                  onClick={placeOrder}
                >
                  {busyId === 'place' ? 'Placing order…' : 'Confirm and place order'}
                </Button>
                <p className="text-center text-[11px] text-[#718078]">Nothing is ordered until you confirm above.</p>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  )
}
