import { Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import Button from '../components/common/Button'
import Card from '../components/common/Card'
import ErrorState from '../components/common/ErrorState'
import LoadingState from '../components/common/LoadingState'
import { cartService } from '../services/cartService'
import { orderService } from '../services/orderService'
import { useAsync } from '../hooks/useAsync'

export default function Cart() {
  const loadCart = useCallback(() => cartService.get(), [])
  const { data, loading, error, execute } = useAsync(loadCart, 'cart')
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const [preview, setPreview] = useState(null)

  const refreshCart = async () => execute()

  const changeQuantity = async (item, nextQuantity) => {
    if (nextQuantity < 1) return
    setPreview(null)
    setBusy(item.id)
    try {
      await cartService.update(item.id, nextQuantity)
      await refreshCart()
    } finally {
      setBusy('')
    }
  }

  const removeItem = async (item) => {
    setPreview(null)
    setBusy(item.id)
    try {
      await cartService.remove(item.id)
      await refreshCart()
    } finally {
      setBusy('')
    }
  }

  const checkoutPreview = async () => {
    setBusy('preview')
    setMessage('')
    try {
      const { data: result } = await orderService.preview()
      setPreview(result)
    } catch (requestError) {
      setMessage(requestError.response?.data?.detail || 'Unable to preview checkout.')
    } finally {
      setBusy('')
    }
  }

  if (loading) return <LoadingState label="Loading your cart..." />
  if (error) return <div className="mx-auto max-w-5xl px-5 py-10"><ErrorState message={error} onRetry={execute} /></div>

  return (
    <div className="mx-auto max-w-6xl px-5 py-10 lg:px-8">
      <div className="mb-8">
        <p className="text-sm font-bold text-orange">Your bag</p>
        <h1 className="mt-1 text-3xl font-bold">Cart</h1>
      </div>
      {message && <p className="mb-5 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{message}</p>}
      {!data?.items?.length ? (
        <Card className="px-6 py-16 text-center">
          <ShoppingBag className="mx-auto h-9 w-9 text-forest" />
          <h2 className="mt-4 text-xl font-bold">Your cart is empty</h2>
          <p className="mt-2 text-sm text-[#718078]">Explore restaurants and add a dish to begin.</p>
          <Link to="/" className="mt-6 inline-flex rounded-full bg-forest px-5 py-3 text-sm font-bold text-white">Explore restaurants</Link>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
          <div className="space-y-3">
            {data.items.map((item) => (
              <Card key={item.id} className="flex items-center justify-between gap-4 p-5">
                <div>
                  <h3 className="font-bold">{item.dish_name}</h3>
                  <p className="mt-1 text-sm text-[#718078]">₹{item.unit_price} each</p>
                </div>
                <div className="flex items-center gap-2">
                  <button type="button" disabled={busy === item.id} onClick={() => changeQuantity(item, item.quantity - 1)} className="grid h-9 w-9 place-items-center rounded-full border border-[#d9e1dc]"><Minus className="h-4 w-4" /></button>
                  <span className="w-8 text-center text-sm font-bold">{item.quantity}</span>
                  <button type="button" disabled={busy === item.id} onClick={() => changeQuantity(item, item.quantity + 1)} className="grid h-9 w-9 place-items-center rounded-full border border-[#d9e1dc]"><Plus className="h-4 w-4" /></button>
                  <button type="button" disabled={busy === item.id} onClick={() => removeItem(item)} className="ml-2 grid h-9 w-9 place-items-center rounded-full text-red-600"><Trash2 className="h-4 w-4" /></button>
                </div>
              </Card>
            ))}
          </div>
          <Card className="h-fit p-6">
            <h2 className="text-lg font-bold">Order summary</h2>
            <div className="mt-5 flex justify-between text-sm">
              <span className="text-[#718078]">Subtotal</span>
              <span className="font-bold">₹{data.subtotal}</span>
            </div>
            {preview && (
              <div className="mt-5 rounded-2xl bg-sage/60 p-4 text-sm">
                <p className="font-bold text-forest">Checkout preview</p>
                <p className="mt-2">Final total: ₹{preview.final_total}</p>
                <p className="mt-1 text-[#718078]">{preview.delivery_address}</p>
              </div>
            )}
            <Button className="mt-6 w-full" onClick={checkoutPreview} disabled={busy === 'preview'}>Preview checkout</Button>
          </Card>
        </div>
      )}
    </div>
  )
}
