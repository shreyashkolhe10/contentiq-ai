import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Link2 } from 'lucide-react';

/** Basic client-side URL check; the backend validates again. */
function isValidUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export default function Hero() {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = url.trim();
    if (!isValidUrl(trimmed)) {
      setError('Please enter a valid YouTube or website URL (starting with http:// or https://).');
      return;
    }
    setError('');
    // Carry the URL through sign-up so it can prefill New Summary after login (Phase 2/4).
    sessionStorage.setItem('contentiq_pending_url', trimmed);
    navigate('/register');
  };

  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-brand-50 to-white">
      <div className="container-page py-20 text-center sm:py-28">
        <span className="inline-flex items-center rounded-full bg-brand-100 px-3 py-1 text-xs font-semibold text-brand-700">
          Runs on local LLMs · Your data stays yours
        </span>
        <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-extrabold tracking-tight text-slate-900 sm:text-6xl">
          Understand Any Content <span className="text-brand-600">With AI</span>
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-slate-600">
          Paste a YouTube video or website link. ContentIQ summarizes it in the format and language you
          choose, then lets you chat with the content and get answers grounded in the source.
        </p>

        <form onSubmit={handleSubmit} className="mx-auto mt-10 max-w-2xl" noValidate>
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Link2 size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="input pl-10 py-3"
                aria-label="Content URL"
                aria-invalid={Boolean(error)}
              />
            </div>
            <button type="submit" className="btn-primary py-3">
              Get Started <ArrowRight size={16} />
            </button>
          </div>
          {error && <p role="alert" className="mt-3 text-left text-sm text-red-600">{error}</p>}
        </form>
      </div>
    </section>
  );
}
