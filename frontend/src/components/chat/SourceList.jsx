import { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, FileText, Play } from 'lucide-react';

export function formatTime(totalSeconds) {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const mm = String(m).padStart(h ? 2 : 1, '0');
  return `${h ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

/** Link to the same YouTube video at a given second. Returns null for anything that isn't a valid URL. */
export function timestampUrl(sourceUrl, seconds) {
  try {
    const url = new URL(sourceUrl);
    url.searchParams.set('t', `${seconds}s`);
    return url.toString();
  } catch {
    return null;
  }
}

/** The excerpts the AI was shown when it answered: the answer's evidence. */
export default function SourceList({ sources, sourceType, sourceUrl }) {
  const [open, setOpen] = useState(false);
  if (!sources?.length) return null;

  // YouTube: the moments of the video the answer came from, visible without opening the sources.
  const moments = sourceType === 'youtube'
    ? [...new Set(sources.filter((s) => s.startSeconds != null).map((s) => s.startSeconds))].sort((a, b) => a - b)
    : [];

  return (
    <div className="mt-2">
      {moments.length > 0 && (
        <div className="mb-1.5 flex flex-wrap items-center gap-1.5" aria-label="Moments in the video">
          {moments.map((sec) => {
            const link = timestampUrl(sourceUrl, sec);
            return link && (
              <a key={sec} href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50">
                <Play size={10} className="fill-current" /> {formatTime(sec)}
              </a>
            );
          })}
        </div>
      )}
      <button type="button" onClick={() => setOpen((v) => !v)} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline" aria-expanded={open}>
        <FileText size={13} /> {sources.length} source{sources.length > 1 ? 's' : ''} {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
      </button>
      {open && (
        <ol className="mt-2 space-y-2">
          {sources.map((s) => {
            const link = sourceType === 'youtube' && s.startSeconds != null ? timestampUrl(sourceUrl, s.startSeconds) : null;
            return (
              <li key={s.index} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700">Source {s.index}</span>
                  {link && (
                    <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:underline">
                      Watch at {formatTime(s.startSeconds)} <ExternalLink size={12} />
                    </a>
                  )}
                </div>
                <p className="max-h-40 overflow-y-auto whitespace-pre-line text-slate-600">{s.text}</p>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
