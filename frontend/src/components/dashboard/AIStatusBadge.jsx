import { useEffect, useState } from 'react';
import { Cpu, Loader2 } from 'lucide-react';
import { fetchAIStatus } from '../../services/authService.js';

/** Shows whether the Python engine + Ollama model are ready. The first check can take a few seconds. */
export default function AIStatusBadge() {
  const [status, setStatus] = useState(null);

  useEffect(() => {
    fetchAIStatus().then(setStatus).catch(() => setStatus({ ready: false, message: 'Could not check AI status.' }));
  }, []);

  if (!status) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-500">
        <Loader2 size={18} className="animate-spin" /> Checking AI status…
      </div>
    );
  }
  return (
    <div className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${status.ready ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
      <Cpu size={18} className="mt-0.5 shrink-0" />
      <div>
        <p className="font-semibold">{status.ready ? `AI ready · ${status.model}` : 'AI not ready'}</p>
        {!status.ready && status.message && <p className="mt-0.5">{status.message}</p>}
      </div>
    </div>
  );
}
