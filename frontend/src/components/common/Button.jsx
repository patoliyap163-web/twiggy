export default function Button({
  children,
  variant = 'primary',
  type = 'button',
  className = '',
  disabled,
  ...props
}) {
  const styles = {
    primary: 'bg-forest text-white hover:bg-[#245445] shadow-sm',
    secondary: 'border border-[#cbd8d1] bg-white text-forest hover:border-forest',
    accent: 'bg-orange text-white hover:bg-[#d9772f] shadow-sm',
    ghost: 'text-forest hover:bg-sage/60',
  }

  return (
    <button
      type={type}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${styles[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}
