export function Button({ children, className = '', type = 'button', ...props }) {
  return (
    <button
      type={type}
      className={`min-h-control min-w-control rounded-control border border-primary bg-primary px-control-x py-control-y font-medium text-primary-contrast focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}
