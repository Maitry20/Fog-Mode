import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { API_BASE, ENV_MODE, type FogApi } from '../api/client';
import { MockApi } from '../api/mock';
import { LiveApi } from '../api/live';

const OVERRIDE = 'fogmode.offline';

interface ApiCtx {
  api: FogApi;
  /** Mode set at build time by VITE_API_MODE. */
  envMode: 'mock' | 'live';
  /** True when a live build was switched to the offline demo. */
  offline: boolean;
  setOffline(on: boolean): void;
}

const Ctx = createContext<ApiCtx | null>(null);
let mockSingleton: MockApi | null = null;
/** The one in-browser backend, shared so trips made anywhere in the app are visible everywhere. */
export const getMock = () => (mockSingleton ??= new MockApi());

export function ApiProvider({ children }: { children: ReactNode }) {
  const [offline, setOfflineState] = useState(() => ENV_MODE === 'live' && sessionStorage.getItem(OVERRIDE) === '1');
  const api = useMemo<FogApi>(() => (ENV_MODE === 'live' && !offline ? new LiveApi(API_BASE) : getMock()), [offline]);
  const setOffline = useCallback((on: boolean) => {
    if (on) sessionStorage.setItem(OVERRIDE, '1');
    else sessionStorage.removeItem(OVERRIDE);
    setOfflineState(on);
  }, []);
  const value = useMemo(() => ({ api, envMode: ENV_MODE, offline, setOffline }), [api, offline, setOffline]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApi(): ApiCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useApi outside ApiProvider');
  return c;
}
