export function Toggle({ id, label, checked, onChange, onText = 'On', offText = 'Off' }) {
  return (
    <label
      htmlFor={id}
      className="flex min-h-control cursor-pointer items-center gap-stack rounded-control px-1 py-1 text-text"
    >
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={onChange}
        aria-label={label}
        className="size-7 shrink-0 cursor-pointer accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      />
      <span className="font-medium">
        {label}: <span>{checked ? onText : offText}</span>
      </span>
    </label>
  )
}
