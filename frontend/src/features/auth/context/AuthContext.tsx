/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Manages client authentication session state (current user, token presence,
 *    login, register, logout) via React Context and localStorage persistence.
 * 2. Why This Design Is Optimal:
 *    Subscribes to `registerUnauthorizedHandler` on mount so any `401` response
 *    from protected backend routes clears stale session state automatically.
 * 3. Invariants & Trade-offs:
 *    Safely parses stored JSON user snapshots on boot without throwing if
 *    localStorage is corrupted; treats server JWT expiration as authoritative.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  clearStoredSession,
  getStoredToken,
  getStoredUserJson,
  registerUnauthorizedHandler,
  setStoredSession,
} from '../../../shared/api/http-client';
import type { AuthPayload, AuthUser } from '../../../shared/types/api.types';
import {
  loginUser,
  registerUser,
  type LoginCredentials,
  type RegisterCredentials,
} from '../api/auth.api';

export interface AuthContextValue {
  readonly user: AuthUser | null;
  readonly isAuthenticated: boolean;
  readonly login: (credentials: LoginCredentials) => Promise<AuthUser>;
  readonly register: (credentials: RegisterCredentials) => Promise<AuthUser>;
  readonly logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readInitialUser(): AuthUser | null {
  const token = getStoredToken();
  const userJson = getStoredUserJson();
  if (!token || !userJson) {
    return null;
  }
  try {
    return JSON.parse(userJson) as AuthUser;
  } catch {
    clearStoredSession();
    return null;
  }
}

export function AuthProvider({
  children,
  initialUser,
}: {
  readonly children: ReactNode;
  readonly initialUser?: AuthUser | null;
}) {
  const [user, setUser] = useState<AuthUser | null>(() =>
    initialUser !== undefined ? initialUser : readInitialUser(),
  );

  const logout = useCallback(() => {
    clearStoredSession();
    setUser(null);
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(logout);
  }, [logout]);

  const applySession = useCallback((payload: AuthPayload): AuthUser => {
    setStoredSession(payload.token, JSON.stringify(payload.user));
    setUser(payload.user);
    return payload.user;
  }, []);

  const login = useCallback(
    async (credentials: LoginCredentials): Promise<AuthUser> => {
      const payload = await loginUser(credentials);
      return applySession(payload);
    },
    [applySession],
  );

  const register = useCallback(
    async (credentials: RegisterCredentials): Promise<AuthUser> => {
      const payload = await registerUser(credentials);
      return applySession(payload);
    },
    [applySession],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: user !== null,
      login,
      register,
      logout,
    }),
    [user, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
