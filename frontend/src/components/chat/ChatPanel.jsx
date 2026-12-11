import { useEffect, useRef, useState } from 'react';
import { Bot, Loader2, SendHorizonal, Trash2, User } from 'lucide-react';
import Alert from '../ui/Alert.jsx';
import SourceList from './SourceList.jsx';
import { clearChat, listMessages, sendMessage } from '../../services/chatService.js';
import { getErrorMessage } from '../../services/api.js';

const SUGGESTIONS = ['What are the main points?', 'Who or what is this about?', 'What conclusions does it reach?'];
const MAX_CHARS = 1000;

export default function ChatPanel({ contentId, sourceType, sourceUrl }) {
  const [messages, setMessages] = useState(null); // null = loading
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const wasBusy = useRef(false);

  useEffect(() => {
    setMessages(null); setError('');
    listMessages(contentId).then(setMessages).catch((e) => { setError(getErrorMessage(e)); setMessages([]); });
  }, [contentId]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages, busy]);

  // The textarea is disabled while the AI works, which drops focus; give it back afterwards.
  useEffect(() => {
    if (wasBusy.current && !busy) inputRef.current?.focus();
    wasBusy.current = busy;
  }, [busy]);

  useEffect(() => {
    if (!busy) return undefined;
    setElapsed(0);
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [busy]);

  const send = async (text) => {
    const question = text.trim();
    if (!question || busy) return;
    setError(''); setBusy(true); setInput('');
    // Show the question immediately; replace it with the saved messages when the answer arrives.
    const pending = { id: `pending-${Date.now()}`, role: 'user', content: question, sources: [] };
    setMessages((m) => [...m, pending]);
    try {
      const saved = await sendMessage(contentId, question);
      setMessages((m) => [...m.filter((x) => x.id !== pending.id), ...saved]);
    } catch (e) {
      setMessages((m) => m.filter((x) => x.id !== pending.id));
      setInput(question); // give the text back so nothing is lost
      setError(getErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input); }
  };

  const clear = async () => {
    if (!window.confirm('Clear this conversation?')) return;
    try { await clearChat(contentId); setMessages([]); } catch (e) { setError(getErrorMessage(e)); }
  };

  const empty = messages && messages.length === 0;

  return (
    <section className="flex h-[34rem] flex-col rounded-xl border border-slate-200 bg-white shadow-sm lg:h-[calc(100vh-14rem)] lg:min-h-[30rem]" aria-label="Chat with this content">
      <header className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
        <h2 className="font-semibold text-slate-900">Chat with this content</h2>
        {!empty && messages && (
          <button type="button" onClick={clear} className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-red-600" disabled={busy}>
            <Trash2 size={14} /> Clear
          </button>
        )}
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4" aria-live="polite">
        {messages === null && <div className="flex justify-center py-10"><Loader2 className="animate-spin text-brand-600" /></div>}

        {empty && (
          <div className="py-6 text-center">
            <Bot className="mx-auto text-slate-300" size={32} />
            <p className="mt-2 text-sm text-slate-600">Ask anything about this content. Answers come only from the content itself, with sources.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" onClick={() => send(s)} disabled={busy} className="rounded-full border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-brand-300 hover:bg-brand-50">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages?.map((m) => (
          <div key={m.id} className={`flex gap-2.5 ${m.role === 'user' ? 'flex-row-reverse' : ''}`}>
            <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${m.role === 'user' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
              {m.role === 'user' ? <User size={14} /> : <Bot size={14} />}
            </span>
            <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${m.role === 'user' ? 'bg-brand-600 text-white' : m.grounded === false ? 'border border-amber-200 bg-amber-50 text-amber-900' : 'bg-slate-100 text-slate-800'}`}>
              <p className="whitespace-pre-line">{m.content}</p>
              {m.role === 'assistant' && <SourceList sources={m.sources} sourceType={sourceType} sourceUrl={sourceUrl} />}
            </div>
          </div>
        ))}

        {busy && (
          <div className="flex items-center gap-2.5 text-sm text-slate-500" role="status">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100"><Loader2 size={14} className="animate-spin" /></span>
            <span>Thinking… ({elapsed}s){elapsed > 10 && ' The first question can take longer.'}</span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-slate-200 p-3">
        <Alert>{error}</Alert>
        <form onSubmit={(e) => { e.preventDefault(); send(input); }} className={`flex items-end gap-2 ${error ? 'mt-2' : ''}`}>
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            rows={2}
            maxLength={MAX_CHARS}
            placeholder="Ask a question about this content…"
            aria-label="Your question"
            className="input resize-none"
            disabled={busy}
          />
          <button type="submit" className="btn-primary h-10 px-3" disabled={busy || !input.trim()} aria-label="Send question">
            <SendHorizonal size={18} />
          </button>
        </form>
        {input.length > MAX_CHARS - 150 && <p className="mt-1 text-right text-xs text-slate-400">{input.length}/{MAX_CHARS}</p>}
      </div>
    </section>
  );
}
