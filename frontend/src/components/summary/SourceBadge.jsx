import { Globe, Video } from 'lucide-react';

export default function SourceBadge({ type }) {
  const yt = type === 'youtube';
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${yt ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>
      {yt ? <Video size={12} /> : <Globe size={12} />} {yt ? 'YouTube' : 'Website'}
    </span>
  );
}
