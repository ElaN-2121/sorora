const TOKEN_COLOR = /^(?:primary(?:-contrast)?|background|surface(?:-[\w-]+)?|text(?:-muted)?|danger|warning(?:-soft)?|success(?:-soft)?|focus|exit(?:-text)?|teal|map-bg)(?:\/\d+)?$/

function hasColorOverride(className, property) {
  return className.split(/\s+/).some((part) => {
    const utility = part.split(':').at(-1).replace(/^!/, '')
    if (!utility.startsWith(`${property}-`)) return false
    return TOKEN_COLOR.test(utility.slice(property.length + 1))
  })
}

export function Button({ children, className = '', type = 'button', ...props }) {
  const background = hasColorOverride(className, 'bg') ? '' : 'bg-primary'
  const foreground = hasColorOverride(className, 'text') ? '' : 'text-primary-contrast'
  const border = hasColorOverride(className, 'border') ? '' : 'border-primary'

  return (
    <button
      type={type}
      className={`min-h-control min-w-control cursor-pointer rounded-control border ${border} ${background} px-control-x py-control-y font-medium ${foreground} transition-opacity focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}
