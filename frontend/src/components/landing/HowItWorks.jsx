const steps = [
  { title: 'Paste a link', text: 'Submit a YouTube video or any website URL.' },
  { title: 'Get your summary', text: 'Choose short, detailed or bullet points, in your language.' },
  { title: 'Chat with it', text: 'Ask questions and see exactly which part of the source supports each answer.' },
];

export default function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-16 bg-slate-50 py-20">
      <div className="container-page">
        <h2 className="text-center text-3xl font-bold text-slate-900">How it works</h2>
        <ol className="mt-12 grid gap-8 md:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s.title} className="text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-brand-600 text-lg font-bold text-white">{i + 1}</span>
              <h3 className="mt-4 font-semibold text-slate-900">{s.title}</h3>
              <p className="mt-2 text-sm text-slate-600">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
