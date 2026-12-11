import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Video, Globe, PlusCircle } from 'lucide-react';
import AIStatusBadge from '../components/dashboard/AIStatusBadge.jsx';
import StatCard from '../components/dashboard/StatCard.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import Alert from '../components/ui/Alert.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { fetchDashboardStats } from '../services/authService.js';
import { getErrorMessage } from '../services/api.js';

export default function Dashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchDashboardStats().then(setStats).catch((e) => setError(getErrorMessage(e)));
  }, []);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Hi, {user?.name?.split(' ')[0]} 👋</h1>
          <p className="text-sm text-slate-600">Here's what's happening with your content.</p>
        </div>
        <Link to="/dashboard/new" className="btn-primary"><PlusCircle size={16} /> Summarize new content</Link>
      </div>

      <AIStatusBadge />

      <Alert>{error}</Alert>

      {!stats && !error ? (
        <div className="flex justify-center py-16"><Spinner size={28} /></div>
      ) : stats && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard icon={FileText} label="Total summaries" value={stats.total} />
            <StatCard icon={Video} label="YouTube videos" value={stats.youtube} tone="red" />
            <StatCard icon={Globe} label="Websites" value={stats.website} tone="emerald" />
          </div>

          <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <h2 className="border-b border-slate-200 px-5 py-4 font-semibold text-slate-900">Recently summarized</h2>
            {stats.recent.length === 0 ? (
              <div className="px-5 py-12 text-center text-sm text-slate-500">
                Nothing here yet. <Link to="/dashboard/new" className="font-semibold text-brand-600 hover:underline">Summarize your first link</Link>.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {stats.recent.map((item) => (
                  <li key={item._id}>
                    <Link to={`/dashboard/content/${item._id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50">
                    {item.sourceType === 'youtube' ? <Video size={18} className="text-red-500" /> : <Globe size={18} className="text-emerald-600" />}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900">{item.title}</p>
                      <p className="truncate text-xs text-slate-500">{item.sourceUrl}</p>
                    </div>
                    <span className="text-xs text-slate-400">{new Date(item.createdAt).toLocaleDateString()}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
