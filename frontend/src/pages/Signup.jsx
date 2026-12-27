import { useState } from 'react'
import { Leaf } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import Button from '../components/common/Button'
import Input from '../components/common/Input'
import { useAuth } from '../context/useAuth'
import { SUPPORTED_CITIES } from '../utils/cities'

export default function Signup() {
  const { signup } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    address: '',
    city: SUPPORTED_CITIES[0],
    diet: 'veg',
    allergens: [],
    budget: 500,
  })
  const [allergens, setAllergens] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await signup({
        ...form,
        budget: Number(form.budget),
        allergens: allergens
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
      })
      navigate('/')
    } catch (requestError) {
      const detail = requestError.response?.data?.detail
      setError(Array.isArray(detail) ? 'Please check the highlighted details.' : detail || 'Unable to create account.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid min-h-[calc(100vh-5rem)] place-items-center px-5 py-10">
      <div className="w-full max-w-xl rounded-4xl border border-[#e4ebe6] bg-white p-7 shadow-soft sm:p-9">
        <div className="mb-8 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-forest text-white"><Leaf className="h-5 w-5" /></div>
          <h1 className="mt-5 text-3xl font-bold">Create your account</h1>
          <p className="mt-2 text-sm text-[#718078]">Tell Twiggy Genie how you like to eat.</p>
        </div>
        <form onSubmit={submit} className="grid gap-5 sm:grid-cols-2">
          <Input id="name" label="Name" required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          <Input id="email" label="Email" type="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          <Input id="password" label="Password" type="password" required minLength={8} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
          <label className="block" htmlFor="city">
            <span className="mb-2 block text-sm font-semibold text-ink">City</span>
            <select id="city" required value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} className="w-full rounded-2xl border border-[#d9e1dc] bg-white px-4 py-3 text-sm outline-none focus:border-forest">
              {SUPPORTED_CITIES.map((city) => (
                <option key={city} value={city}>{city}</option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-[#718078]">Supported service cities</span>
          </label>
          <Input id="address" label="Address" required className="sm:col-span-2" value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} />
          <label className="block" htmlFor="diet">
            <span className="mb-2 block text-sm font-semibold text-ink">Diet</span>
            <select id="diet" value={form.diet} onChange={(event) => setForm({ ...form, diet: event.target.value })} className="w-full rounded-2xl border border-[#d9e1dc] bg-white px-4 py-3 text-sm outline-none focus:border-forest">
              <option value="veg">Vegetarian</option>
              <option value="nonveg">Non-vegetarian</option>
              <option value="jain">Jain</option>
              <option value="eggetarian">Eggetarian</option>
            </select>
          </label>
          <Input id="budget" label="Default budget" type="number" min="1" required value={form.budget} onChange={(event) => setForm({ ...form, budget: event.target.value })} />
          <Input id="allergens" label="Allergens (comma-separated)" className="sm:col-span-2" placeholder="peanuts, sesame" value={allergens} onChange={(event) => setAllergens(event.target.value)} />
          {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700 sm:col-span-2">{error}</p>}
          <Button type="submit" className="sm:col-span-2" disabled={busy}>{busy ? 'Creating account...' : 'Create account'}</Button>
        </form>
        <p className="mt-6 text-center text-sm text-[#718078]">
          Already have an account? <Link className="font-bold text-forest" to="/login">Log in</Link>
        </p>
      </div>
    </div>
  )
}
