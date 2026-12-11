import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PlusCircle, Search, Trash2 } from 'lucide-react';
import Alert from '../components/ui/Alert.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import SourceBadge from '../components/summary/SourceBadge.jsx';
import DownloadButtons from '../components/summary/DownloadButtons.jsx';
import { deleteSummary, listSummaries } from '../services/summaryService.js';
import { getErrorMessage } from '../services/api.js';

export default function Library() {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  // Wait for typing to pause before searching.
  useEffect(() => {
    const t = setTimeout(() => { setDebounced(query.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [query]);

  const load = useCallback(() => {
    setError('');
    listSummaries({ q: debounced, page }).then(setData).catch((e) => setError(getErrorMessage(e)));
  }, [debounced, page]);

  useEffect(load, [load]);

  const remove = async (item) => {
    if (!window.confirm(`Delete "${item.title}"?`)) return;
    try { await deleteSummary(item.id); load(); } catch (e) { setError(getErrorMessage(e)); }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Library</h1>
          <p className="text-sm text-slate-600">{data ? `${data.total} saved ${data.total === 1 ? 'summary' : 'summaries'}` : 'Your saved summaries'}</p>
        </div>
        <Link to="/dashboard/new" className="btn-primary"><PlusCircle size={16} /> New summary</Link>
      </div>

      <div className="relative max-w-md">
        <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input className="input pl-10" placeholder="Search titles, links and summaries…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search summaries" />
      </div>

      <Alert>{error}</Alert>

      {!data && !error ? (
        <div className="flex justify-center py-16"><Spinner size={28} /></div>
      ) : data && data.items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center text-sm text-slate-500">
          {debounced ? 'No summaries match your search.' : <>Nothing saved yet. <Link to="/dashboard/new" className="font-semibold text-brand-600 hover:underline">Create your first summary</Link>.</>}
        </div>
      ) : data && (
        <>
          <ul className="grid gap-4 sm:grid-cols-2">
            {data.items.map((item) => (
              <li key={item.id} className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md">
                <div className="flex items-center justify-between">
                  <SourceBadge type={item.sourceType} />
                  <span className="text-xs text-slate-400">{new Date(item.createdAt).toLocaleDateString()}</span>
                </div>
                <Link to={`/dashboard/content/${item.id}`} className="mt-3 font-semibold text-slate-900 hover:text-brand-700">{item.title}</Link>
                <p className="mt-1.5 line-clamp-3 flex-1 text-sm text-slate-600">{item.preview}</p>
                <div className="mt-4 flex items-center justify-between">
                  <Link to={`/dashboard/content/${item.id}`} className="text-sm font-semibold text-brand-600 hover:underline">Open</Link>
                  <DownloadButtons id={item.id} compact onError={setError} />
                  <button onClick={() => remove(item)} className="text-slate-400 hover:text-red-600" aria-label={`Delete ${item.title}`}><Trash2 size={16} /></button>
                </div>
              </li>
            ))}
          </ul>
          {data.pages > 1 && (
            <div className="flex items-center justify-center gap-3">
              <button className="btn-secondary px-3 py-1.5" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
              <span className="text-sm text-slate-600">Page {data.page} of {data.pages}</span>
              <button className="btn-secondary px-3 py-1.5" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Next</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
