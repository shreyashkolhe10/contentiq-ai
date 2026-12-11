import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessagesSquare } from 'lucide-react';
import Alert from '../components/ui/Alert.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import SourceBadge from '../components/summary/SourceBadge.jsx';
import { listConversations } from '../services/chatService.js';
import { getErrorMessage } from '../services/api.js';

export default function ChatHistory() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    listConversations().then(setItems).catch((e) => setError(getErrorMessage(e)));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Chat History</h1>
        <p className="text-sm text-slate-600">Pick up a conversation where you left off.</p>
      </div>

      <Alert>{error}</Alert>

      {!items && !error ? (
        <div className="flex justify-center py-16"><Spinner size={28} /></div>
      ) : items && items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center text-sm text-slate-500">
          <MessagesSquare className="mx-auto mb-2 text-slate-300" />
          No conversations yet. Open a summary from <Link to="/dashboard/library" className="font-semibold text-brand-600 hover:underline">My Library</Link> and ask it a question.
        </div>
      ) : items && (
        <ul className="space-y-3">
          {items.map((c) => (
            <li key={c.contentId}>
              <Link to={`/dashboard/content/${c.contentId}`} className="block rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md">
                <div className="flex items-center justify-between gap-3">
                  <SourceBadge type={c.sourceType} />
                  <span className="text-xs text-slate-400">{new Date(c.lastAt).toLocaleString()}</span>
                </div>
                <p className="mt-2 font-semibold text-slate-900">{c.title}</p>
                <p className="mt-1 truncate text-sm text-slate-600"><span className="font-medium">{c.lastRole === 'user' ? 'You' : 'AI'}:</span> {c.lastMessage}</p>
                <p className="mt-2 text-xs text-slate-400">{c.messageCount} message{c.messageCount === 1 ? '' : 's'}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
