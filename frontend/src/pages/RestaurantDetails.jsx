import { Clock3, Leaf, Star } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { useCallback, useState } from 'react'
import DishCard from '../components/restaurant/DishCard'
import ErrorState from '../components/common/ErrorState'
import LoadingState from '../components/common/LoadingState'
import { restaurantService } from '../services/restaurantService'
import { cartService } from '../services/cartService'
import { useAsync } from '../hooks/useAsync'
import { useCart } from '../context/useCart'
import { useToast } from '../context/useToast'
import { getCartErrorMessage } from '../utils/cartError'

export default function RestaurantDetails() {
  const { restaurantId } = useParams()
  const [diet, setDiet] = useState('')
  const [adding, setAdding] = useState('')
  const { refreshCart } = useCart()
  const showToast = useToast()
  const loadRestaurant = useCallback(
    () => restaurantService.get(restaurantId),
    [restaurantId],
  )
  const loadMenu = useCallback(
    () => restaurantService.getMenu(restaurantId, {
      page_size: 100,
      ...(diet ? { veg_type: diet } : {}),
    }),
    [restaurantId, diet],
  )
  const restaurantState = useAsync(loadRestaurant, restaurantId)
  const menuState = useAsync(
    loadMenu,
    `${restaurantId}:${diet}`,
  )

  const addDish = async (dish) => {
    setAdding(dish.id)
    try {
      await cartService.add(dish.id, 1)
      showToast(`${dish.name} added to your cart.`)
      await refreshCart().catch(() => {
        showToast('The dish was added, but the cart could not be refreshed.', 'error')
      })
    } catch (error) {
      showToast(
        getCartErrorMessage(error, 'Unable to add this dish right now. Please try again.'),
        'error',
      )
    } finally {
      setAdding('')
    }
  }

  if (restaurantState.loading || menuState.loading) return <LoadingState label="Loading restaurant..." />
  if (restaurantState.error) return <div className="mx-auto max-w-5xl px-5 py-10"><ErrorState message={restaurantState.error} onRetry={restaurantState.execute} /></div>
  const restaurant = restaurantState.data
  const accepting = restaurant.accepting_orders ?? restaurant.is_open

  return (
    <div className="mx-auto max-w-7xl px-5 py-8 lg:px-8">
      <section className="rounded-4xl bg-gradient-to-br from-[#dfeade] to-[#f4d8b6] px-6 py-10 sm:px-10">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div>
            <p className="text-sm font-bold text-forest">{restaurant.cuisine} · {restaurant.city}</p>
            <h1 className="mt-2 text-4xl font-bold">{restaurant.name}</h1>
            <div className="mt-4 flex flex-wrap gap-3 text-sm text-[#617069]">
              <span className="flex items-center gap-1.5"><Star className="h-4 w-4 fill-orange text-orange" /> {restaurant.rating}</span>
              <span className="flex items-center gap-1.5"><Clock3 className="h-4 w-4" /> {restaurant.open_hours}</span>
              {restaurant.eta_minutes != null && (
                <span className="rounded-full bg-white/80 px-2.5 py-0.5 font-semibold text-forest">
                  ~{restaurant.eta_minutes} min
                </span>
              )}
              <span
                title={`Relative price level ${restaurant.price_band} of 3`}
                aria-label={`Relative price level ${restaurant.price_band} of 3`}
              >
                Price · {'₹'.repeat(restaurant.price_band)}
              </span>
            </div>
          </div>
          <span className={`w-fit rounded-full px-4 py-2 text-sm font-bold ${accepting ? 'bg-white text-forest' : 'bg-[#f4dfd8] text-[#9b3e32]'}`}>
            {accepting ? 'Accepting orders' : 'Closed'}
          </span>
        </div>
        {!accepting && (
            <p className="mt-3 text-sm font-semibold text-[#9b3e32]">
              This restaurant is currently closed and not accepting orders. Listed hours: {restaurant.open_hours}.
            </p>
        )}
      </section>

      <section className="mt-8">
        <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-2xl font-bold">Menu</h2>
          <div className="flex gap-2 overflow-x-auto">
            {[['', 'All'], ['veg', 'Vegetarian'], ['egg', 'Egg'], ['nonveg', 'Non-veg'], ['jain', 'Jain']].map(([value, label]) => (
              <button key={label} type="button" onClick={() => setDiet(value)} className={`rounded-full px-4 py-2 text-sm font-bold ${diet === value ? 'bg-forest text-white' : 'border border-[#d9e1dc] bg-white text-forest'}`}>{label}</button>
            ))}
          </div>
        </div>
        {menuState.error && <ErrorState message={menuState.error} onRetry={menuState.execute} />}
        {!menuState.error && menuState.data?.items?.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {menuState.data.items.map((dish) => <DishCard key={dish.id} dish={dish} busy={adding === dish.id} restaurantOpen={accepting} onAdd={addDish} />)}
          </div>
        ) : !menuState.loading ? (
          <div className="rounded-4xl border border-dashed border-[#d9e1dc] bg-white px-6 py-14 text-center">
            <Leaf className="mx-auto h-7 w-7 text-forest" />
            <p className="mt-3 font-bold">No dishes match this filter.</p>
          </div>
        ) : null}
      </section>
    </div>
  )
}
