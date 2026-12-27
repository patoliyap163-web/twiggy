import { Leaf, Plus } from 'lucide-react'
import Card from '../common/Card'

export default function DishCard({ dish, onAdd, busy, restaurantOpen = true }) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="mb-2 flex items-center gap-2">
            {dish.veg_type === 'veg' && <Leaf className="h-4 w-4 text-emerald-600" />}
            {dish.jain_friendly && (
              <span className="rounded-full bg-sage px-2 py-0.5 text-[10px] font-bold text-forest">Jain</span>
            )}
          </div>
          <h3 className="font-bold text-ink">{dish.name}</h3>
          <p className="mt-1 text-sm text-[#718078]">
            {dish.veg_type === 'egg' ? 'Egg' : dish.veg_type} · Prep {dish.prep_minutes} min
            {dish.eta_minutes != null ? ` · ~${dish.eta_minutes} min delivery` : ''}
          </p>
          <p className="mt-3 text-base font-bold text-forest">₹{dish.price}</p>
        </div>
        <button
          type="button"
          disabled={!dish.is_available || !restaurantOpen || busy}
          onClick={() => onAdd(dish)}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-forest text-white disabled:cursor-not-allowed disabled:opacity-40"
          aria-label={`Add ${dish.name} to cart`}
        >
          <Plus className="h-5 w-5" />
        </button>
      </div>
    </Card>
  )
}
