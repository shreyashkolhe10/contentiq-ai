export default function FormField({ label, id, error, hint, ...inputProps }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-700">{label}</label>
      <input id={id} className={`input ${error ? 'border-red-400 focus:border-red-500 focus:ring-red-100' : ''}`} aria-invalid={Boolean(error)} {...inputProps} />
      {error ? <p className="mt-1 text-xs text-red-600">{error}</p> : hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}
