import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Copy, ExternalLink, Languages, Loader2, Trash2, TriangleAlert } from 'lucide-react';
import Alert from '../components/ui/Alert.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import FormatTabs from '../components/summary/FormatTabs.jsx';
import FormattedText from '../components/summary/FormattedText.jsx';
import LanguageTabs, { LANGUAGES } from '../components/summary/LanguageTabs.jsx';
import DownloadButtons from '../components/summary/DownloadButtons.jsx';
import SourceBadge from '../components/summary/SourceBadge.jsx';
import ChatPanel from '../components/chat/ChatPanel.jsx';
import { deleteSummary, generateLanguage, getSummary } from '../services/summaryService.js';
import { getErrorMessage } from '../services/api.js';

export default function ContentWorkspace() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [summary, setSummary] = useState(null);
  const [format, setFormat] = useState('short');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [language, setLanguage] = useState('english');
  const [generating, setGenerating] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    setSummary(null); setError(''); setLanguage('english');
    getSummary(id)
      .then((s) => { setSummary(s); setFormat(s.defaultFormat); })
      .catch((e) => setError(getErrorMessage(e)));
  }, [id]);

  useEffect(() => {
    if (!generating) return undefined;
    setElapsed(0);
    const t = setInterval(() => setElapsed((v) => v + 1), 1000);
    return () => clearInterval(t);
  }, [generating]);

  const texts = summary ? (language === 'english' ? summary.summaries : summary.translations?.[language]) : null;
  const langInfo = LANGUAGES.find((l) => l.id === language);

  const generate = async () => {
    setError(''); setGenerating(true);
    const target = language;
    try { setSummary(await generateLanguage(id, target)); }
    catch (e) { setError(getErrorMessage(e)); }
    finally { setGenerating(false); }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(texts[format]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard blocked: ignore */ }
  };

  const remove = async () => {
    if (!window.confirm('Delete this summary? This cannot be undone.')) return;
    try { await deleteSummary(id); navigate('/dashboard/library', { replace: true }); }
    catch (e) { setError(getErrorMessage(e)); }
  };

  if (error && !summary) {
    return (
      <div className="space-y-4">
        <Alert>{error}</Alert>
        <Link to="/dashboard/library" className="btn-secondary">Back to library</Link>
      </div>
    );
  }
  if (!summary) return <div className="flex justify-center py-20"><Spinner size={28} /></div>;

  return (
    <div className="space-y-6">
      <Link to="/dashboard/library" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900">
        <ArrowLeft size={16} /> Library
      </Link>

      <div>
        <div className="flex flex-wrap items-center gap-3">
          <SourceBadge type={summary.sourceType} />
          <span className="text-xs text-slate-500">{new Date(summary.createdAt).toLocaleString()}</span>
        </div>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">{summary.title}</h1>
        <a href={summary.sourceUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex max-w-full items-center gap-1.5 text-sm text-brand-600 hover:underline">
          <span className="truncate">{summary.sourceUrl}</span> <ExternalLink size={14} className="shrink-0" />
        </a>
      </div>

      <Alert>{error}</Alert>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-4">
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <LanguageTabs value={language} onChange={setLanguage} disabled={generating} available={summary.translations || {}} />
            <DownloadButtons id={id} language={language} disabled={!texts || generating} onError={setError} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <FormatTabs value={format} onChange={setFormat} />
            <button type="button" onClick={copy} disabled={!texts} className="btn-secondary px-3 py-1.5">
              {copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}
            </button>
          </div>

          {summary.truncated && (
            <div className="flex gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <TriangleAlert size={16} className="mt-0.5 shrink-0" />
              <p>This content is very long, so only the first part (about {summary.charCount.toLocaleString()} characters) was summarized.</p>
            </div>
          )}

          {texts ? (
            <div lang={langInfo.lang}>
              {language === 'marathi' && (
                <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
                  Marathi is written by a small local model that is not trained on it, so expect mistakes.
                </p>
              )}
              <FormattedText text={texts[format]} />
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-5 py-8 text-center">
              <Languages className="mx-auto text-slate-400" size={28} />
              <p className="mt-2 text-sm text-slate-600">
                This summary has not been written in <span lang={langInfo.lang} className="font-semibold">{langInfo.label}</span> ({langInfo.name}) yet.
              </p>
              <button type="button" onClick={generate} disabled={generating} className="btn-primary mt-4">
                {generating ? <><Loader2 size={16} className="animate-spin" /> Writing in {langInfo.name}… {elapsed}s</> : <>Generate {langInfo.name} summary</>}
              </button>
              {generating && <p className="mt-2 text-xs text-slate-500" role="status">This runs on your local model and usually takes a minute or two. Please keep this page open.</p>}
            </div>
          )}
        </section>

        <button onClick={remove} className="btn-secondary w-full text-red-600 hover:bg-red-50">
          <Trash2 size={16} /> Delete summary
        </button>
        </div>

        <ChatPanel contentId={id} sourceType={summary.sourceType} sourceUrl={summary.sourceUrl} />
      </div>
    </div>
  );
}
