import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { tokenStore } from '../services/api.js';
import { fetchMe, loginUser, registerUser } from '../services/authService.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  // If a token exists we must verify it before deciding whether the user is logged in.
  const [loading, setLoading] = useState(Boolean(tokenStore.get()));

  useEffect(() => {
    if (!tokenStore.get()) return;
    fetchMe()
      .then(setUser)
      .catch(() => tokenStore.clear()) // expired / invalid token
      .finally(() => setLoading(false));
  }, []);

  const handleAuth = useCallback(({ token, user: u }) => {
    tokenStore.set(token);
    setUser(u);
    return u;
  }, []);

  const login = useCallback((creds) => loginUser(creds).then(handleAuth), [handleAuth]);
  const register = useCallback((data) => registerUser(data).then(handleAuth), [handleAuth]);
  const logout = useCallback(() => {
    tokenStore.clear();
    setUser(null);
  }, []);

  // Any 401 from the API (expired token) logs the user out everywhere.
  useEffect(() => {
    const onUnauthorized = () => logout();
    window.addEventListener('contentiq:unauthorized', onUnauthorized);
    return () => window.removeEventListener('contentiq:unauthorized', onUnauthorized);
  }, [logout]);

  const value = useMemo(
    () => ({ user, loading, isAuthenticated: Boolean(user), login, register, logout }),
    [user, loading, login, register, logout]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
