export function Input({ id, label, className = '', ...props }) {
  return (
    <div className="grid gap-stack">
      <label className="font-medium text-text" htmlFor={id}>
        {label}
        {props.required ? <span aria-hidden="true"> *</span> : null}
      </label>
      <input
        id={id}
        className={`min-h-control rounded-control border border-border bg-surface px-field-x py-field-y text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${className}`}
        aria-required={props.required || undefined}
        {...props}
      />
    </div>
  )
}
