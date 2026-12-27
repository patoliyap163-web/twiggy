import { useEffect, useRef, useState } from 'react'
import { Copy, Search } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import Card from '../common/Card'
import { orderService } from '../../services/orderService'
import { formatISTDateTime } from '../../utils/formatTime'

const LIFECYCLE = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']
const CANCELLABLE = ['PLACED', 'ACCEPTED', 'PREPARING']

function formatRemaining(seconds) {
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60
  return minutes ? `${minutes}m ${remainingSeconds}s` : `${remainingSeconds}s`
}

export default function OrderTrackingCard({ initialOrder }) {
  const navigate = useNavigate()
  const [order, setOrder] = useState(initialOrder)
  const [remaining, setRemaining] = useState((initialOrder.eta_remaining_minutes || 0) * 60)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)

  useEffect(() => {
    if (order.status === 'DELIVERED' || order.status === 'CANCELLED') return undefined
    const timer = window.setInterval(() => {
      setRemaining((seconds) => Math.max(0, seconds - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [order.status])

  useEffect(() => {
    if (order.status === 'DELIVERED' || order.status === 'CANCELLED') return undefined
    const poll = async () => {
      if (inFlight.current) return
      inFlight.current = true
      try {
        const { data } = await orderService.status(order.id)
        setOrder((current) => ({ ...current, ...data, id: data.id || current.id }))
        setRemaining((data.eta_remaining_minutes || 0) * 60)
        setError('')
      } catch (requestError) {
        setError(requestError.response?.data?.detail || 'Unable to refresh order tracking.')
      } finally {
        inFlight.current = false
      }
    }
    const timer = window.setInterval(poll, 15000)
    return () => window.clearInterval(timer)
  }, [order.id, order.status])

  useEffect(() => {
    if (order.status === 'DELIVERED' || order.status === 'CANCELLED') return undefined
    const controller = new AbortController()
    orderService.events(order.id, {
      signal: controller.signal,
      onUpdate: (event) => {
        const incoming = event.order
        if (!incoming) return
        setOrder((current) => ({ ...current, ...incoming, id: incoming.id || current.id }))
        setRemaining((incoming.eta_remaining_minutes || 0) * 60)
      },
    }).catch((requestError) => {
      if (requestError.name !== 'AbortError') {
        setError(requestError.message || 'Live order tracking disconnected.')
      }
    })
    return () => controller.abort()
  }, [order.id, order.status])

  const cancel = async () => {
    setBusy(true)
    setError('')
    try {
      const { data } = await orderService.cancel(order.id)
      setOrder((current) => ({ ...current, ...data, id: data.id || current.id }))
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'Unable to cancel this order.')
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(order.id)
      setCopied(true)
    } catch {
      setError('Could not copy the order ID.')
    }
  }

  const currentIndex = LIFECYCLE.indexOf(order.status)

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider text-[#718078]">{order.status}</p>
          <h2 className="mt-2 font-bold">Order {order.id.slice(0, 8)}</h2>
          <p className="mt-1 break-all font-mono text-xs text-[#718078]">ID: {order.id}</p>
          <p className="mt-1 text-sm text-[#718078]">{order.items?.length || 0} items · ₹{order.final_total}</p>
          <p className="mt-1 text-xs text-[#718078]">Placed {formatISTDateTime(order.created_at)}</p>
        </div>
        <div className="flex gap-3">
          <button type="button" onClick={copy} className="flex items-center gap-1 text-xs font-bold text-forest">
            <Copy className="h-3.5 w-3.5" /> {copied ? 'Copied' : 'Copy ID'}
          </button>
          {order.status !== 'CANCELLED' && (
            <button type="button" onClick={() => navigate('/chat', { state: { trackOrderId: order.id } })} className="flex items-center gap-1 text-xs font-bold text-forest">
              <Search className="h-3.5 w-3.5" /> Ask Genie
            </button>
          )}
        </div>
      </div>

      {order.status !== 'CANCELLED' && (
        <div className="mt-5">
          <div className="grid grid-cols-5 gap-1">
            {LIFECYCLE.map((status, index) => (
              <div key={status} className="text-center">
                <div className={`mx-auto h-2 w-full rounded-full ${currentIndex >= index ? 'bg-forest' : 'bg-[#d9e1dc]'}`} />
                <p className={`mt-2 text-[9px] font-semibold sm:text-[10px] ${currentIndex >= index ? 'text-forest' : 'text-[#718078]'}`}>{status.replaceAll('_', ' ')}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 rounded-2xl bg-sage/60 p-3 text-sm">
            <p className="font-bold">{order.status.replaceAll('_', ' ')}</p>
            <p className="mt-1 text-xs text-[#53635b]">
              {order.status === 'DELIVERED'
                ? 'Delivered.'
                : order.eta_minutes != null
                    ? `Estimated delivery in about ${formatRemaining(remaining)}`
                  : 'Delivery estimate unavailable.'}
            </p>
            <p className="mt-1 text-[10px] text-[#718078]">Simulated tracking · live status events with polling fallback</p>
          </div>
        </div>
      )}
      {order.status === 'CANCELLED' && <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">This order was cancelled and is no longer trackable.</p>}

      {order.fulfillments?.length > 0 && (
        <div className="mt-5 space-y-3">
          {order.fulfillments.map((fulfillment) => (
            <section key={fulfillment.id} className="rounded-2xl border border-[#e7ece8] p-4">
              <div className="flex flex-wrap justify-between gap-2">
                <h3 className="font-bold">{fulfillment.restaurant_name}</h3>
                <span className="text-xs font-bold text-forest">{fulfillment.status.replaceAll('_', ' ')}</span>
              </div>
              <ul className="mt-2 space-y-1 text-xs text-[#718078]">
                {fulfillment.items.map((item) => (
                  <li key={item.id}>{item.quantity} × {item.dish_name} · ₹{item.subtotal}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {order.status_history?.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-xs font-bold text-forest">Status history</summary>
          <ul className="mt-2 space-y-1 text-xs text-[#718078]">
            {order.status_history.map((entry, index) => (
              <li key={`${entry.changed_at}-${index}`}>
                {entry.status.replaceAll('_', ' ')} · {formatISTDateTime(entry.changed_at)}
                {entry.restaurant_id ? ` · ${entry.restaurant_id}` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}
      {CANCELLABLE.includes(order.status) && (
        <button type="button" disabled={busy} onClick={cancel} className="mt-4 rounded-full border border-red-200 px-4 py-2 text-xs font-bold text-red-700 disabled:opacity-50">
          {busy ? 'Cancelling…' : 'Cancel order'}
        </button>
      )}
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-xs text-red-700">{error}</p>}
    </Card>
  )
}
