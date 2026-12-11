export const FORMATS = [
  { id: 'short', label: 'Short' },
  { id: 'detailed', label: 'Detailed' },
  { id: 'bullets', label: 'Bullet points' },
];

export default function FormatTabs({ value, onChange }) {
  return (
    <div role="tablist" aria-label="Summary format" className="inline-flex rounded-lg bg-slate-100 p-1">
      {FORMATS.map((f) => (
        <button
          key={f.id}
          type="button"
          role="tab"
          aria-selected={value === f.id}
          onClick={() => onChange(f.id)}
          className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition ${value === f.id ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
        >
          {f.label}
        </button>
      ))}
    </div>
  );
}
