import { Search, SlidersHorizontal } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import ErrorState from '../components/common/ErrorState'
import LoadingState from '../components/common/LoadingState'
import RestaurantCard from '../components/restaurant/RestaurantCard'
import { useAuth } from '../context/useAuth'
import { orderService } from '../services/orderService'
import { restaurantService } from '../services/restaurantService'
import { useAsync } from '../hooks/useAsync'

const PAGE_SIZE = 24

export default function Home() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [filters, setFilters] = useState({ search: '', city: '', cuisine: '', vegetarian: false })
  const [query, setQuery] = useState({})
  const [page, setPage] = useState(1)
  const [usualResult, setUsualResult] = useState(null)
  const usual =
    user && usualResult?.userId === user.id ? usualResult.summary : null
  const [mealPeriod] = useState(() => {
    const hour = Number(
      new Intl.DateTimeFormat('en-IN', {
        hour: '2-digit',
        hourCycle: 'h23',
        timeZone: 'Asia/Kolkata',
      }).format(new Date()),
    )
    if (hour >= 5 && hour < 11) return 'breakfast'
    if (hour >= 11 && hour < 16) return 'lunch'
    if (hour >= 16 && hour < 19) return 'evening snacks'
    if (hour >= 19 && hour < 23) return 'dinner'
    return 'late-night'
  })
  useEffect(() => {
    if (!user) return undefined
    let active = true
    orderService.usual()
      .then(({ data: summary }) => {
        if (active) {
          setUsualResult({
            userId: user.id,
            summary: summary?.has_history ? summary : null,
          })
        }
      })
      .catch(() => {
        if (active) setUsualResult({ userId: user.id, summary: null })
      })
    return () => {
      active = false
    }
  }, [user])
  const loadRestaurants = useCallback(
    () => restaurantService.list({ ...query, page, page_size: PAGE_SIZE }),
    [page, query],
  )
  const { data, loading, error, execute } = useAsync(
    loadRestaurants,
    `${page}:${JSON.stringify(query)}`,
  )

  const submit = (event) => {
    event.preventDefault()
    setPage(1)
    setQuery({
      ...(filters.search && { search: filters.search }),
      ...(filters.city && { city: filters.city }),
      ...(filters.cuisine && { cuisine: filters.cuisine }),
      ...(filters.vegetarian && { vegetarian: true }),
    })
  }

  return (
    <div className="mx-auto max-w-7xl px-5 py-10 lg:px-8 lg:py-14">
      <section className="overflow-hidden rounded-4xl bg-forest px-6 py-10 text-white sm:px-10 lg:px-14 lg:py-14">
        <p className="mb-3 text-sm font-bold uppercase tracking-[0.18em] text-[#b9cfc4]">Tonight, delivered</p>
        <h1 className="max-w-2xl text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
          Find a meal worth talking about.
        </h1>
        <p className="mt-5 max-w-xl text-base text-[#d7e3dc]">
          Discover restaurants, explore real menus, and let Twiggy Genie help you decide.
        </p>
        <form onSubmit={submit} className="mt-8 grid gap-3 rounded-3xl bg-white p-3 md:grid-cols-[1fr_180px_180px_auto]">
          <label className="flex items-center gap-3 px-3">
            <Search className="h-5 w-5 text-[#829189]" />
            <input value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} placeholder="Restaurant or dish" className="w-full border-0 bg-transparent py-2 text-sm text-ink outline-none" />
          </label>
          <input value={filters.city} onChange={(event) => setFilters({ ...filters, city: event.target.value })} placeholder="City" className="rounded-2xl border border-[#e1e7e3] px-4 py-3 text-sm text-ink outline-none" />
          <input value={filters.cuisine} onChange={(event) => setFilters({ ...filters, cuisine: event.target.value })} placeholder="Cuisine" className="rounded-2xl border border-[#e1e7e3] px-4 py-3 text-sm text-ink outline-none" />
          <button type="submit" className="flex items-center justify-center gap-2 rounded-2xl bg-orange px-5 py-3 text-sm font-bold text-white">
            <SlidersHorizontal className="h-4 w-4" /> Search
          </button>
        </form>
        <label className="mt-4 inline-flex items-center gap-2 text-sm text-[#d7e3dc]">
          <input type="checkbox" checked={filters.vegetarian} onChange={(event) => setFilters({ ...filters, vegetarian: event.target.checked })} className="h-4 w-4 accent-orange" />
          Vegetarian options only
        </label>
      </section>

      <section className="mt-5 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => navigate('/chat', { state: { suggestion: `Suggest a profile-compatible ${mealPeriod} for me.` } })}
          className="rounded-full border border-[#d9e1dc] bg-white px-4 py-2 text-sm font-semibold text-forest"
        >
          Suggest a {mealPeriod} meal
        </button>
        {usual && (
          <button
            type="button"
            onClick={() => navigate('/chat', { state: { suggestion: `Can you help me order my usual from ${usual.restaurant_name}?` } })}
            className="rounded-full border border-[#d9e1dc] bg-white px-4 py-2 text-sm font-semibold text-forest"
          >
            Your usual: {usual.dish_name} · {usual.restaurant_name}
          </button>
        )}
      </section>

      <section className="mt-10">
        <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-bold text-orange">Explore nearby</p>
            <h2 className="mt-1 text-2xl font-bold">Restaurants</h2>
          </div>
          {data && (
            <div className="text-right text-sm text-[#718078]">
              <p>{data.total} restaurants · Price level: more ₹ symbols means a higher price band</p>
              {data.total > 0 && (
                <p className="mt-1">
                  Showing {(data.page - 1) * data.page_size + 1}–
                  {Math.min(data.page * data.page_size, data.total)} of {data.total}
                </p>
              )}
            </div>
          )}
        </div>
        {loading && <LoadingState label="Finding restaurants..." />}
        {!loading && error && <ErrorState message={error} onRetry={execute} />}
        {!loading && !error && data && (
          data.items?.length ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {data.items.map((restaurant) => <RestaurantCard key={restaurant.id} restaurant={restaurant} />)}
            </div>
          ) : (
            <div className="rounded-4xl border border-dashed border-[#d9e1dc] bg-white px-6 py-16 text-center">
              <h3 className="font-bold">No restaurants found</h3>
              <p className="mt-2 text-sm text-[#718078]">Try changing the city, cuisine, or search filters.</p>
            </div>
          )
        )}
        {!loading && !error && data?.pages > 1 && (
          <nav aria-label="Restaurant pages" className="mt-8 flex items-center justify-center gap-4">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((current) => current - 1)}
              className="rounded-full border border-[#d9e1dc] bg-white px-4 py-2 text-sm font-semibold text-forest disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-sm text-[#718078]">Page {data.page} of {data.pages}</span>
            <button
              type="button"
              disabled={page >= data.pages}
              onClick={() => setPage((current) => current + 1)}
              className="rounded-full border border-[#d9e1dc] bg-white px-4 py-2 text-sm font-semibold text-forest disabled:opacity-40"
            >
              Next
            </button>
          </nav>
        )}
      </section>
    </div>
  )
}
