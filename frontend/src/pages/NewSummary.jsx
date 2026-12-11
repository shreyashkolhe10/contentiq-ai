import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Link2, Sparkles } from 'lucide-react';
import Alert from '../components/ui/Alert.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import FormatTabs from '../components/summary/FormatTabs.jsx';
import { createSummary } from '../services/summaryService.js';
import { getErrorMessage } from '../services/api.js';

export default function NewSummary() {
  const navigate = useNavigate();
  const [url, setUrl] = useState('');
  const [format, setFormat] = useState('short');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const timer = useRef(null);

  // A URL typed on the landing page is carried over once.
  useEffect(() => {
    try {
      const pending = sessionStorage.getItem('contentiq_pending_url');
      if (pending) { setUrl(pending); sessionStorage.removeItem('contentiq_pending_url'); }
    } catch { /* storage unavailable: ignore */ }
    return () => clearInterval(timer.current);
  }, []);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    setElapsed(0);
    timer.current = setInterval(() => setElapsed((s) => s + 1), 1000);
    try {
      const summary = await createSummary(url.trim(), format);
      navigate(`/dashboard/content/${summary.id}`);
    } catch (err) {
      setError(getErrorMessage(err));
      setBusy(false);
    } finally {
      clearInterval(timer.current);
    }
  };

  const stage = elapsed < 8 ? 'Fetching the content…' : elapsed < 25 ? 'Reading and splitting the text…' : 'Summarizing with the local AI model…';

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">New summary</h1>
        <p className="text-sm text-slate-600">Paste a YouTube video (with captions) or a website link.</p>
      </div>

      <form onSubmit={onSubmit} className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm" noValidate>
        <Alert>{error}</Alert>

        <div>
          <label htmlFor="url" className="mb-1.5 block text-sm font-medium text-slate-700">Content URL</label>
          <div className="relative">
            <Link2 size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input id="url" type="url" className="input pl-10" placeholder="https://www.youtube.com/watch?v=…  or  https://example.com/article" value={url} onChange={(e) => setUrl(e.target.value)} disabled={busy} required />
          </div>
        </div>

        <div>
          <p className="mb-1.5 text-sm font-medium text-slate-700">Show first</p>
          <FormatTabs value={format} onChange={setFormat} />
          <p className="mt-1.5 text-xs text-slate-500">All three formats are generated, so you can switch any time.</p>
        </div>

        <button type="submit" className="btn-primary w-full" disabled={busy || !url.trim()}>
          {busy ? <><Spinner size={16} className="text-white" /> Working…</> : <><Sparkles size={16} /> Summarize</>}
        </button>

        {busy && (
          <div className="rounded-lg bg-brand-50 px-4 py-3 text-sm text-brand-800" role="status">
            <p className="font-medium">{stage} <span className="font-normal text-brand-600">({elapsed}s)</span></p>
            <p className="mt-0.5 text-brand-700">Long videos and articles can take a few minutes on a local model. Keep this page open.</p>
          </div>
        )}
      </form>
    </div>
  );
}
