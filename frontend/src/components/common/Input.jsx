export default function Input({ label, error, className = '', id, ...props }) {
  return (
    <label className={`block ${className}`} htmlFor={id}>
      {label && (
        <span className="mb-2 block text-sm font-semibold text-ink">{label}</span>
      )}
      <input
        id={id}
        className="w-full rounded-2xl border border-[#d9e1dc] bg-white px-4 py-3 text-sm text-ink outline-none transition placeholder:text-[#96a49e] focus:border-forest focus:ring-4 focus:ring-sage/60"
        {...props}
      />
      {error && <span className="mt-1.5 block text-sm text-red-600">{error}</span>}
    </label>
  )
}
