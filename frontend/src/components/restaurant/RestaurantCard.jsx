import { Clock3, Star } from 'lucide-react'
import { Link } from 'react-router-dom'
import Card from '../common/Card'

export default function RestaurantCard({ restaurant }) {
  const accepting = restaurant.accepting_orders ?? restaurant.is_open
  return (
    <Card className="overflow-hidden transition hover:-translate-y-1">
      <div className="h-36 bg-gradient-to-br from-[#dfeade] via-[#eef2df] to-[#f4d8b6]">
        <div className="flex h-full items-end justify-between p-5">
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${accepting ? 'bg-white text-forest' : 'bg-[#f4dfd8] text-[#9b3e32]'}`}>
            {accepting ? 'Accepting orders' : 'Closed'}
          </span>
          <span className="flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-bold text-ink">
            <Star className="h-3.5 w-3.5 fill-orange text-orange" /> {restaurant.rating}
          </span>
        </div>
      </div>
      <div className="p-5">
        <div className="mb-2 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-ink">{restaurant.name}</h3>
            <p className="mt-1 text-sm text-[#718078]">{restaurant.cuisine} · {restaurant.city}</p>
          </div>
          <span
            title={`Relative price level ${restaurant.price_band} of 3`}
            aria-label={`Relative price level ${restaurant.price_band} of 3`}
            className="rounded-full bg-sage px-2.5 py-1 text-xs font-bold text-forest"
          >
            Price · {'₹'.repeat(restaurant.price_band)}
          </span>
        </div>
        <div className="mt-5 flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#718078]">
            <span className="flex items-center gap-1">
              <Clock3 className="h-4 w-4" /> {restaurant.open_hours}
            </span>
            {restaurant.eta_minutes != null && (
              <span className="rounded-full bg-sage px-2 py-0.5 text-forest">
                ~{restaurant.eta_minutes} min
              </span>
            )}
          </div>
          <Link to={`/restaurants/${restaurant.id}`} className="shrink-0 text-sm font-bold text-forest">
            View menu →
          </Link>
        </div>
      </div>
    </Card>
  )
}
