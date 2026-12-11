import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';

export default function Logo({ to = '/' }) {
  return (
    <Link to={to} className="flex items-center gap-2 text-lg font-bold text-slate-900">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
        <Sparkles size={18} />
      </span>
      <span>Content<span className="text-brand-600">IQ</span></span>
    </Link>
  );
}
