export function Toggle({ id, label, checked, onChange, onText = 'On', offText = 'Off' }) {
  return (
    <div className="flex min-h-control items-center gap-stack">
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={onChange}
        aria-label={label}
        className="size-6 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      />
      <label className="min-h-control content-center text-text" htmlFor={id}>
        {label}: <span>{checked ? onText : offText}</span>
      </label>
    </div>
  )
}
