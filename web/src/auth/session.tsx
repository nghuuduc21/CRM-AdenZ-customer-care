import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { get, post, setUnauthorizedHandler } from '../api/client';
import type { Role } from '../lib/labels';

export interface User { username: string; name: string; role: Role; email: string | null; saleId: number | null }

interface SessionValue {
  user: User | null;
  needsSetup: boolean;
  loading: boolean;
  isAdmin: boolean;
  /** Marketing, boss and admin may retrain the model. */
  canTrain: boolean;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const session = await get<{ user: User | null; needsSetup: boolean }>('/api/session');
    setUser(session.user);
    setNeedsSetup(session.needsSetup);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    refresh().catch(() => setUser(null)).finally(() => setLoading(false));
  }, [refresh]);

  const value: SessionValue = {
    user, needsSetup, loading, refresh,
    isAdmin: user?.role === 'admin',
    canTrain: !!user && ['admin', 'boss', 'marketing'].includes(user.role),
    signOut: async () => { await post('/api/logout'); setUser(null); },
  };
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession outside SessionProvider');
  return value;
}
