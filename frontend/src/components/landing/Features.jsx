import { Video, Globe, MessageSquareText, Languages, Library, Clock } from 'lucide-react';

const features = [
  { icon: Video, title: 'YouTube summaries', text: 'Pull transcripts from any video and turn them into clear summaries.' },
  { icon: Globe, title: 'Website summaries', text: 'Extract the readable content of any article or web page.' },
  { icon: MessageSquareText, title: 'Chat with content', text: 'Ask follow-up questions. Answers are grounded in the source and cite it.' },
  { icon: Languages, title: 'Multilingual', text: 'Get summaries in English, Hindi or Marathi.' },
  { icon: Clock, title: 'Video timestamps', text: 'Jump straight to the moment in the video an answer came from.' },
  { icon: Library, title: 'Personal library', text: 'Save, search, reopen and export summaries as TXT or PDF.' },
];

export default function Features() {
  return (
    <section id="features" className="scroll-mt-16 py-20">
      <div className="container-page">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold text-slate-900">Everything you need to digest content faster</h2>
          <p className="mt-3 text-slate-600">Powered by LangChain, retrieval-augmented generation and a locally hosted Llama model.</p>
        </div>
        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {features.map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm transition hover:shadow-md">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-100 text-brand-600">
                <Icon size={20} />
              </span>
              <h3 className="mt-4 font-semibold text-slate-900">{title}</h3>
              <p className="mt-2 text-sm text-slate-600">{text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
