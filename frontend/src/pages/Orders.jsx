import { Copy, PackageCheck, Search } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import ErrorState from '../components/common/ErrorState'
import LoadingState from '../components/common/LoadingState'
import Card from '../components/common/Card'
import { orderService } from '../services/orderService'
import { useAsync } from '../hooks/useAsync'
import { useCallback } from 'react'

export default function Orders() {
  const navigate = useNavigate()
  const [copied, setCopied] = useState('')
  const loadOrders = useCallback(() => orderService.list(), [])
  const { data, loading, error, execute } = useAsync(loadOrders, 'orders')

  if (loading) return <LoadingState label="Loading orders..." />
  if (error) return <div className="mx-auto max-w-5xl px-5 py-10"><ErrorState message={error} onRetry={execute} /></div>

  const copyOrderId = async (orderId) => {
    await navigator.clipboard?.writeText(orderId)
    setCopied(orderId)
  }

  const trackInChat = (orderId) => {
    navigate('/chat', { state: { trackOrderId: orderId } })
  }

  return (
    <div className="mx-auto max-w-5xl px-5 py-10">
      <p className="text-sm font-bold text-orange">Your activity</p>
      <h1 className="mt-1 text-3xl font-bold">Orders</h1>
      {!data?.length ? (
        <Card className="mt-8 px-6 py-16 text-center">
          <PackageCheck className="mx-auto h-9 w-9 text-forest" />
          <h2 className="mt-4 text-xl font-bold">No orders yet</h2>
          <p className="mt-2 text-sm text-[#718078]">Your placed orders will appear here.</p>
        </Card>
      ) : (
        <div className="mt-8 space-y-4">
          {data.map((order) => (
            <Card key={order.id} className="p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#718078]">{order.status}</p>
                  <h2 className="mt-2 font-bold">Order {order.id.slice(0, 8)}</h2>
                  <p className="mt-1 break-all font-mono text-xs text-[#718078]">ID: {order.id}</p>
                  <p className="mt-1 text-sm text-[#718078]">{order.items?.length || 0} items · ₹{order.final_total}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-2">
                  <span className="rounded-full bg-sage px-3 py-1 text-xs font-bold text-forest">{order.status}</span>
                  <button type="button" onClick={() => copyOrderId(order.id)} className="flex items-center gap-1 text-xs font-bold text-forest">
                    <Copy className="h-3.5 w-3.5" /> {copied === order.id ? 'Copied' : 'Copy ID'}
                  </button>
                </div>
              </div>
              {order.status !== 'CANCELLED' && (
                <button type="button" onClick={() => trackInChat(order.id)} className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-[#d9e1dc] bg-white px-4 py-3 text-sm font-bold text-forest">
                  <Search className="h-4 w-4" /> Track in Genie
                </button>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
