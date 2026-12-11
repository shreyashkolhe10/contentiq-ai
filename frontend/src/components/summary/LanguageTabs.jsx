import { Check } from 'lucide-react';

export const LANGUAGES = [
  { id: 'english', label: 'English', name: 'English', lang: 'en' },
  { id: 'hindi', label: 'हिन्दी', name: 'Hindi', lang: 'hi' },
  { id: 'marathi', label: 'मराठी', name: 'Marathi', lang: 'mr' },
];

/** English is always available; Hindi/Marathi show a check once they have been generated. */
export default function LanguageTabs({ value, onChange, available, disabled }) {
  return (
    <div role="tablist" aria-label="Summary language" className="inline-flex rounded-lg bg-slate-100 p-1">
      {LANGUAGES.map((l) => (
        <button
          key={l.id}
          type="button"
          role="tab"
          lang={l.lang}
          aria-selected={value === l.id}
          disabled={disabled}
          onClick={() => onChange(l.id)}
          className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium transition disabled:opacity-60 ${value === l.id ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
        >
          {l.label}
          {l.id !== 'english' && available[l.id] && <Check size={12} className="text-emerald-600" aria-label="generated" />}
        </button>
      ))}
    </div>
  );
}
