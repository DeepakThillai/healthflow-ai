import { createContext, useContext, useState, type ReactNode } from 'react';
import type { AuthUser, AuthStaff } from './api';

export type SessionMode = 'patient' | 'ops';

interface Session {
  mode: SessionMode;
  token: string;
  user: AuthUser | null;      // set when mode === 'patient'
  staff: AuthStaff | null;    // set when mode === 'ops'
}

interface AuthContextValue {
  session: Session | null;
  signInPatient: (token: string, user: AuthUser) => void;
  signInStaff: (token: string, staff: AuthStaff) => void;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => {
    const stored = localStorage.getItem('hf_session');
    if (stored) {
      try { return JSON.parse(stored) as Session; } catch { /* ignore */ }
    }
    return null;
  });

  const persist = (s: Session | null) => {
    setSession(s);
    if (s) {
      localStorage.setItem('hf_session', JSON.stringify(s));
      localStorage.setItem('hf_token', s.token);
    } else {
      localStorage.removeItem('hf_session');
      localStorage.removeItem('hf_token');
    }
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        signInPatient: (token, user) => persist({ mode: 'patient', token, user, staff: null }),
        signInStaff: (token, staff) => persist({ mode: 'ops', token, user: null, staff }),
        signOut: () => persist(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
