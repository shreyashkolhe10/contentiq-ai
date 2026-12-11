import { useState } from 'react';
import { FileDown, Loader2 } from 'lucide-react';
import { downloadSummary } from '../../services/summaryService.js';
import { getErrorMessage } from '../../services/api.js';

/** TXT and PDF download buttons for one summary in one language (all three formats in the file). */
export default function DownloadButtons({ id, language = 'english', disabled, onError, compact = false }) {
  const [busy, setBusy] = useState('');

  const go = async (type) => {
    setBusy(type);
    try { await downloadSummary(id, { type, language }); }
    catch (e) { onError?.(getErrorMessage(e)); }
    finally { setBusy(''); }
  };

  const cls = compact ? 'inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50' : 'btn-secondary px-3 py-1.5';
  return (
    <div className="inline-flex items-center gap-2">
      {['txt', 'pdf'].map((type) => (
        <button key={type} type="button" onClick={() => go(type)} disabled={disabled || Boolean(busy)} className={cls} aria-label={`Download as ${type.toUpperCase()}`}>
          {busy === type ? <Loader2 size={compact ? 12 : 14} className="animate-spin" /> : <FileDown size={compact ? 12 : 14} />}
          {type.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
