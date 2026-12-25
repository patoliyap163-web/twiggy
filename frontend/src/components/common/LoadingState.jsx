export default function LoadingState({ label = 'Loading...' }) {
  return (
    <div className="flex min-h-48 items-center justify-center">
      <div className="flex items-center gap-3 text-sm font-semibold text-[#65766f]">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-sage border-t-forest" />
        {label}
      </div>
    </div>
  )
}
