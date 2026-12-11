import Logo from '../Logo.jsx';

export default function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-slate-50">
      <div className="container-page flex flex-col items-center justify-between gap-4 py-8 sm:flex-row">
        <Logo />
        <p className="text-sm text-slate-500">
          Built with React, Express, LangChain and Ollama.
        </p>
        <p className="text-sm text-slate-500">&copy; {new Date().getFullYear()} ContentIQ</p>
      </div>
    </footer>
  );
}
