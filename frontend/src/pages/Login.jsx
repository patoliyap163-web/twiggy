import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Leaf } from 'lucide-react'
import Button from '../components/common/Button'
import Input from '../components/common/Input'
import { useAuth } from '../context/useAuth'

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [form, setForm] = useState({ email: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await login(form)
      navigate(location.state?.from || '/')
    } catch (requestError) {
      setError(
        requestError.response?.data?.detail ||
          'Unable to log in. Check your details and try again.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid min-h-[calc(100vh-5rem)] place-items-center px-5 py-10">
      <div className="w-full max-w-md rounded-4xl border border-[#e4ebe6] bg-white p-7 shadow-soft sm:p-9">
        <div className="mb-8 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-forest text-white"><Leaf className="h-5 w-5" /></div>
          <h1 className="mt-5 text-3xl font-bold">Welcome back</h1>
          <p className="mt-2 text-sm text-[#718078]">Log in to continue to Twiggy Genie.</p>
        </div>
        <form onSubmit={submit} className="space-y-5">
          <Input id="email" label="Email" type="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          <Input id="password" label="Password" type="password" required value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
          {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
          <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Signing in...' : 'Log in'}</Button>
        </form>
        <p className="mt-6 text-center text-sm text-[#718078]">
          New to Twiggy? <Link className="font-bold text-forest" to="/signup">Create an account</Link>
        </p>
      </div>
    </div>
  )
}
