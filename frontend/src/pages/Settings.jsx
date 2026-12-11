import { useAuth } from '../context/AuthContext.jsx';

export default function Settings() {
  const { user } = useAuth();
  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Settings</h1>
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div><p className="text-xs font-medium uppercase text-slate-500">Name</p><p className="text-slate-900">{user?.name}</p></div>
        <div><p className="text-xs font-medium uppercase text-slate-500">Email</p><p className="text-slate-900">{user?.email}</p></div>
        <div><p className="text-xs font-medium uppercase text-slate-500">Member since</p><p className="text-slate-900">{user && new Date(user.createdAt).toLocaleDateString()}</p></div>
      </div>
      <p className="text-sm text-slate-500">Default summary format and language preferences arrive with Phase 7.</p>
    </div>
  );
}
