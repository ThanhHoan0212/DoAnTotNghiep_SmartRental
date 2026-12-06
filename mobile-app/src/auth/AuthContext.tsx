import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, clearTokens, getRefreshToken, saveTokens } from '@/src/lib/api';
import type { AuthResponse, User } from '@/src/types';

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  register: (input: { fullName: string; email: string; password: string; phone?: string; role: 'TENANT' | 'LANDLORD' }) => Promise<void>;
  signOut: () => Promise<void>;
  reloadUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const reloadUser = useCallback(async () => {
    try {
      setUser(await api.get<User>('/users/me'));
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api.get<User>('/users/me').then((nextUser) => {
      if (active) setUser(nextUser);
    }).catch(() => {
      if (active) setUser(null);
    }).finally(() => {
      if (active) setIsLoading(false);
    });
    return () => { active = false; };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const response = await api.post<AuthResponse>('/auth/login', { email, password });
    await saveTokens(response.accessToken, response.refreshToken);
    setUser(response.user);
  }, []);

  const register = useCallback(async (input: { fullName: string; email: string; password: string; phone?: string; role: 'TENANT' | 'LANDLORD' }) => {
    const response = await api.post<AuthResponse>('/auth/register', input);
    await saveTokens(response.accessToken, response.refreshToken);
    setUser(response.user);
  }, []);

  const signOut = useCallback(async () => {
    try {
      const refreshToken = await getRefreshToken();
      await api.post<void>('/auth/logout', refreshToken ? { refreshToken } : undefined);
    } finally {
      await clearTokens();
      setUser(null);
    }
  }, []);

  const value = useMemo(() => ({ user, isLoading, signIn, register, signOut, reloadUser }), [user, isLoading, signIn, register, signOut, reloadUser]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth phải nằm trong AuthProvider.');
  return context;
}
