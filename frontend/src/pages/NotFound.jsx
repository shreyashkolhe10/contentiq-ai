import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <p className="text-6xl font-extrabold text-brand-600">404</p>
      <p className="text-slate-600">We couldn't find that page.</p>
      <Link to="/" className="btn-primary">Go home</Link>
    </div>
  );
}
