import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { get, post, setUnauthorizedHandler } from '../api/client';
import type { Role } from '../lib/labels';

export interface User { username: string; name: string; role: Role; email: string | null; saleId: number | null }
/** The admin can look at the app as another role (and as one sale) while presenting. */
export interface ViewAs { role: Role; saleId: number | null; saleName: string | null }

interface SessionValue {
  user: User | null;
  needsSetup: boolean;
  loading: boolean;
  /** Presenting tools on (view-as, simulated-data badge). Off: the app as staff will use it. */
  demoMode: boolean;
  /** The role whose screens are shown: the user's own, or the admin's "view as". */
  role: Role | null;
  /** The sale whose leads are shown (a sale's own, or the one picked in "view as"). */
  saleId: number | null;
  saleName: string | null;
  isAdmin: boolean;
  viewAs: ViewAs | null;
  setViewAs: (v: ViewAs | null) => void;
  /** Marketing, managers and admin may retrain the model. */
  canTrain: boolean;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const KEY = 'care.viewAs';
const readViewAs = (): ViewAs | null => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [viewAs, setViewAsState] = useState<ViewAs | null>(readViewAs);

  const refresh = useCallback(async () => {
    const session = await get<{ user: User | null; needsSetup: boolean; demoMode?: boolean }>('/api/session');
    setUser(session.user);
    setDemoMode(!!session.demoMode);
    setNeedsSetup(session.needsSetup);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    refresh().catch(() => setUser(null)).finally(() => setLoading(false));
  }, [refresh]);

  const setViewAs = (v: ViewAs | null) => {
    setViewAsState(v);
    try { if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); } catch { /* not remembered */ }
  };

  const isAdmin = user?.role === 'admin';
  const view = isAdmin && demoMode ? viewAs : null;
  const role = user ? view?.role ?? user.role : null;
  const value: SessionValue = {
    user, needsSetup, loading, demoMode, refresh, isAdmin, viewAs: view, setViewAs, role,
    saleId: user?.role === 'sale' ? user.saleId : view?.role === 'sale' ? view.saleId : null,
    saleName: user?.role === 'sale' ? user.name : view?.role === 'sale' ? view.saleName : null,
    canTrain: !!role && ['admin', 'boss', 'marketing'].includes(role),
    signOut: async () => { await post('/api/logout'); setUser(null); },
  };
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession outside SessionProvider');
  return value;
}

/** Where each role starts. */
export const HOME: Record<Role, string> = { sale: '/hom-nay', boss: '/tong-quan', marketing: '/marketing', admin: '/tong-quan' };
