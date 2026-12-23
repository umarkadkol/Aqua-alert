import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../utils/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [authState, setAuthState] = useState({
    loading: true,
    authenticated: false,
    user: null,
    db: null,
  });

  const refreshAuth = useCallback(async () => {
    try {
      const data = await apiFetch('/api/me');
      const next = {
        loading: false,
        authenticated: Boolean(data?.authenticated),
        user: data?.user || null,
        db: data?.db || null,
      };
      setAuthState(next);
      return next;
    } catch {
      const next = { loading: false, authenticated: false, user: null, db: null };
      setAuthState(next);
      return next;
    }
  }, []);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const updateDbStatus = useCallback((db) => {
    if (!db) return;
    setAuthState((prev) => ({ ...prev, db }));
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/logout', { method: 'POST' });
    } catch {
      // Clear local session state regardless
    }
    setAuthState((prev) => ({
      ...prev,
      loading: false,
      authenticated: false,
      user: null,
    }));
  }, []);

  return (
    <AuthContext.Provider
      value={{
        ...authState,
        refreshAuth,
        updateDbStatus,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
