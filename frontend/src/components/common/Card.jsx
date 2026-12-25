export default function Card({ children, className = '', as: Component = 'div' }) {
  return (
    <Component className={`rounded-4xl border border-[#e7ece8] bg-white shadow-soft ${className}`}>
      {children}
    </Component>
  )
}
