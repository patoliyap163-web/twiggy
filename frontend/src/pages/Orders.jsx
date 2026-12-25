import { PackageCheck } from 'lucide-react'
import ErrorState from '../components/common/ErrorState'
import LoadingState from '../components/common/LoadingState'
import Card from '../components/common/Card'
import { orderService } from '../services/orderService'
import { useAsync } from '../hooks/useAsync'
import { useCallback } from 'react'

export default function Orders() {
  const loadOrders = useCallback(() => orderService.list(), [])
  const { data, loading, error, execute } = useAsync(loadOrders, 'orders')

  if (loading) return <LoadingState label="Loading orders..." />
  if (error) return <div className="mx-auto max-w-5xl px-5 py-10"><ErrorState message={error} onRetry={execute} /></div>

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
                  <p className="mt-1 text-sm text-[#718078]">{order.items?.length || 0} items · ₹{order.final_total}</p>
                </div>
                <span className="rounded-full bg-sage px-3 py-1 text-xs font-bold text-forest">{order.status}</span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
