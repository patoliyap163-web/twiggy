import { useState } from 'react'
import Button from '../components/common/Button'
import Card from '../components/common/Card'
import Input from '../components/common/Input'
import { useAuth } from '../context/useAuth'
import { authService } from '../services/authService'
import { SUPPORTED_CITIES } from '../utils/cities'

export default function Profile() {
  const { user, refreshUser, logout } = useAuth()
  const [form, setForm] = useState({
    name: user?.name || '',
    address: user?.address || '',
    city: SUPPORTED_CITIES.includes(user?.city) ? user.city : SUPPORTED_CITIES[0],
    diet: user?.diet || 'veg',
    budget: user?.default_budget || 500,
    allergens: (user?.allergens || []).join(', '),
  })
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)


  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setMessage('')
    setError('')
    try {
      const cityChanged = form.city !== user?.city
      await authService.updateProfile({
        ...form,
        budget: Number(form.budget),
        allergens: form.allergens
          .split(',')
          .map((allergen) => allergen.trim())
          .filter(Boolean),
      })
      if (cityChanged) {
        localStorage.removeItem('twiggy_chat_conversation_id')
      }
      await refreshUser()
      setMessage(
        cityChanged
          ? 'Profile updated. Active chat session cleared for your new city.'
          : 'Profile updated.',
      )
    } catch (requestError) {
      setError(requestError.response?.data?.detail || 'Unable to update profile.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-5 py-10">
      <p className="text-sm font-bold text-orange">Account</p>
      <h1 className="mt-1 text-3xl font-bold">Profile</h1>
      <Card className="mt-8 p-6 sm:p-8">
        <form onSubmit={submit} className="grid gap-5 sm:grid-cols-2">
          <Input id="profile-name" label="Name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          <label className="block" htmlFor="profile-city">
            <span className="mb-2 block text-sm font-semibold text-ink">City</span>
            <select id="profile-city" required value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} className="w-full rounded-2xl border border-[#d9e1dc] bg-white px-4 py-3 text-sm outline-none focus:border-forest">
              {SUPPORTED_CITIES.map((city) => (
                <option key={city} value={city}>{city}</option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-[#718078]">Supported service cities</span>
          </label>
          <Input id="profile-address" label="Address" className="sm:col-span-2" value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} />
          <label className="block" htmlFor="profile-diet">
            <span className="mb-2 block text-sm font-semibold text-ink">Diet</span>
            <select id="profile-diet" value={form.diet} onChange={(event) => setForm({ ...form, diet: event.target.value })} className="w-full rounded-2xl border border-[#d9e1dc] bg-white px-4 py-3 text-sm outline-none focus:border-forest">
              <option value="veg">Vegetarian</option>
              <option value="nonveg">Non-vegetarian</option>
              <option value="jain">Jain</option>
              <option value="eggetarian">Eggetarian</option>
            </select>
          </label>
          <Input id="profile-budget" label="Default budget" type="number" min="1" value={form.budget} onChange={(event) => setForm({ ...form, budget: event.target.value })} />
          <Input id="profile-allergens" label="Allergens (comma-separated)" className="sm:col-span-2" value={form.allergens} onChange={(event) => setForm({ ...form, allergens: event.target.value })} placeholder="e.g. peanuts, soy" />
          {message && <p className="rounded-2xl bg-sage px-4 py-3 text-sm text-forest sm:col-span-2">{message}</p>}
          {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700 sm:col-span-2">{error}</p>}
          <Button type="submit" className="sm:col-span-2" disabled={busy}>{busy ? 'Saving...' : 'Save profile'}</Button>
        </form>
        <button type="button" onClick={logout} className="mt-6 text-sm font-bold text-red-700">Log out</button>
      </Card>
    </div>
  )
}
