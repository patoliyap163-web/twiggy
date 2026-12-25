import { Leaf } from 'lucide-react'
import { Link } from 'react-router-dom'

export default function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2 text-ink">
      <span className="grid h-10 w-10 place-items-center rounded-full bg-forest text-white">
        <Leaf className="h-5 w-5" />
      </span>
      <span className="text-lg font-bold tracking-tight">Twiggy Genie</span>
    </Link>
  )
}
