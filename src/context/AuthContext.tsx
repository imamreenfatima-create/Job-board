import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  GoogleAuthProvider,
  onIdTokenChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { auth, googleAuthProvider, googleSheetsProvider } from '../lib/firebase';
import {
  callRpc,
  getAuthToken,
  loginWithAdminPassword,
  loginWithEmailPassword,
  resetEmailPassword,
  setAuthToken,
  setEmailPassword,
  setupAdminPassword,
} from '../lib/api';
import type { CandidateProfile, Company, User, UserRole } from '../types';

// Strictly in-memory OAuth access token cache for Google Workspace (never persisted to storage)
let cachedGoogleAccessToken: string | null = null;
let hasCustomAdminSession = false;

interface AuthContextValue {
  user: User | null;
  profile: CandidateProfile | null;
  company: Company | null;
  creditBalance: number;
  needsOnboarding: boolean;
  demoMode: boolean;
  assistantEnabled: boolean;
  loading: boolean;
  googleAccessToken: string | null;
  refreshMe: () => Promise<void>;
  loginWithGoogle: (params?: {
    role?: UserRole;
    companyName?: string;
  }) => Promise<{ needsOnboarding: boolean }>;
  loginAsAdmin: (email: string, password: string) => Promise<{ needsOnboarding: boolean }>;
  claimAdminAccess: (email: string, password: string) => Promise<{ needsOnboarding: boolean }>;
  loginWithEmail: (email: string, password: string) => Promise<{ needsOnboarding: boolean }>;
  setupEmailPassword: (payload: {
    email: string;
    password: string;
    confirmPassword: string;
    name?: string;
    role?: 'candidate' | 'recruiter';
    companyName?: string;
    code?: string;
  }) => Promise<{ needsOnboarding: boolean }>;
  completeEmailPasswordReset: (payload: {
    email: string;
    code: string;
    newPassword: string;
    confirmPassword: string;
  }) => Promise<{ needsOnboarding: boolean }>;
  connectGoogleSheets: () => Promise<string>;
  clearGoogleSheetsToken: () => void;
  switchWorkspaceRole: (role: UserRole) => Promise<{ needsOnboarding: boolean }>;
  logout: () => Promise<void>;
  setProfile: React.Dispatch<React.SetStateAction<CandidateProfile | null>>;
  setUser: React.Dispatch<React.SetStateAction<User | null>>;
  setCreditBalance: React.Dispatch<React.SetStateAction<number>>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<CandidateProfile | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [creditBalance, setCreditBalance] = useState(0);
  const [demoMode, setDemoMode] = useState(true);
  const [assistantEnabled, setAssistantEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [googleAccessToken, setGoogleAccessToken] = useState<string | null>(
    cachedGoogleAccessToken
  );

  const pendingSignupRef = useRef<{ role?: UserRole; companyName?: string } | null>(null);

  const fetchMe = useCallback(
    async (extra?: { requestedRole?: UserRole; companyName?: string }) => {
      const res = await callRpc<{
        user: User | null;
        profile?: CandidateProfile | null;
        company?: Company | null;
        creditBalance?: number;
        needsOnboarding?: boolean;
        settings?: { demo_mode: boolean; assistant_enabled: boolean };
      }>('me.get', extra || {});
      setUser(res.user);
      setProfile(res.profile ?? null);
      setCompany(res.company ?? null);
      setCreditBalance(res.creditBalance ?? 0);
      if (res.settings) {
        setDemoMode(res.settings.demo_mode);
        setAssistantEnabled(res.settings.assistant_enabled);
      }
      return res;
    },
    []
  );

  const refreshMe = useCallback(async () => {
    try {
      const fbUser = auth.currentUser;
      if (!fbUser) {
        if (hasCustomAdminSession && getAuthToken()) {
          await fetchMe();
          return;
        }
        cachedGoogleAccessToken = null;
        setGoogleAccessToken(null);
        setAuthToken(null);
        setUser(null);
        setProfile(null);
        setCompany(null);
        return;
      }
      const token = await fbUser.getIdToken();
      hasCustomAdminSession = false;
      setAuthToken(token);
      await fetchMe();
    } catch {
      setUser(null);
      setProfile(null);
    } finally {
      setLoading(false);
    }
  }, [fetchMe]);

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (fbUser) => {
      if (hasCustomAdminSession && getAuthToken()) {
        setLoading(false);
        return;
      }
      if (!fbUser) {
        cachedGoogleAccessToken = null;
        setGoogleAccessToken(null);
        setAuthToken(null);
        setUser(null);
        setProfile(null);
        setCompany(null);
        setCreditBalance(0);
        setLoading(false);
        return;
      }

      try {
        const token = await fbUser.getIdToken();
        setAuthToken(token);
        const pending = pendingSignupRef.current;
        pendingSignupRef.current = null;
        await fetchMe(
          pending
            ? { requestedRole: pending.role, companyName: pending.companyName }
            : undefined
        );
      } catch {
        setUser(null);
        setProfile(null);
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [fetchMe]);

  const loginWithGoogle = async (params?: { role?: UserRole; companyName?: string }) => {
    pendingSignupRef.current = params || null;
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const token = await cred.user.getIdToken(true);
      setAuthToken(token);
      const pending = pendingSignupRef.current;
      pendingSignupRef.current = null;
      const res = await fetchMe(
        pending
          ? { requestedRole: pending.role, companyName: pending.companyName }
          : undefined
      );
      return { needsOnboarding: Boolean(res.needsOnboarding) };
    } catch (err) {
      pendingSignupRef.current = null;
      throw err;
    }
  };

  const loginAsAdmin = async (email: string, password: string) => {
    const { token } = await loginWithAdminPassword(email, password);
    hasCustomAdminSession = true;
    setAuthToken(token);
    const res = await fetchMe();
    return { needsOnboarding: Boolean(res.needsOnboarding) };
  };

  const claimAdminAccess = async (email: string, password: string) => {
    const { token } = await setupAdminPassword(email, password);
    hasCustomAdminSession = true;
    setAuthToken(token);
    const res = await fetchMe();
    return { needsOnboarding: Boolean(res.needsOnboarding) };
  };

  const loginWithEmail = async (email: string, password: string) => {
    const { token } = await loginWithEmailPassword(email, password);
    hasCustomAdminSession = true;
    setAuthToken(token);
    const res = await fetchMe();
    return { needsOnboarding: Boolean(res.needsOnboarding) };
  };

  const setupEmailPassword = async (payload: {
    email: string;
    password: string;
    confirmPassword: string;
    name?: string;
    role?: 'candidate' | 'recruiter';
    companyName?: string;
    code?: string;
  }) => {
    const { token } = await setEmailPassword(payload);
    hasCustomAdminSession = true;
    setAuthToken(token);
    const res = await fetchMe();
    return { needsOnboarding: Boolean(res.needsOnboarding) };
  };

  const completeEmailPasswordReset = async (payload: {
    email: string;
    code: string;
    newPassword: string;
    confirmPassword: string;
  }) => {
    const { token } = await resetEmailPassword(payload);
    hasCustomAdminSession = true;
    setAuthToken(token);
    const res = await fetchMe();
    return { needsOnboarding: Boolean(res.needsOnboarding) };
  };

  const clearGoogleSheetsToken = useCallback(() => {
    cachedGoogleAccessToken = null;
    setGoogleAccessToken(null);
  }, []);

  const connectGoogleSheets = async (): Promise<string> => {
    const cred = await signInWithPopup(auth, googleSheetsProvider);
    const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
    if (!hasCustomAdminSession || !getAuthToken()) {
      const idToken = await cred.user.getIdToken(true);
      setAuthToken(idToken);
    }
    const accessToken = oauthCred?.accessToken?.trim() || '';
    if (!accessToken) {
      throw new Error('Could not obtain Google Sheets access permission. Please try again.');
    }
    cachedGoogleAccessToken = accessToken;
    setGoogleAccessToken(accessToken);
    return accessToken;
  };

  const switchWorkspaceRole = async (role: UserRole) => {
    const res = await callRpc<{
      user: User;
      profile: CandidateProfile | null;
      company: Company | null;
      creditBalance: number;
      needsOnboarding: boolean;
      settings: { demo_mode: boolean; assistant_enabled: boolean };
    }>('auth.switchRole', { role });
    setUser(res.user);
    setProfile(res.profile ?? null);
    setCompany(res.company ?? null);
    setCreditBalance(res.creditBalance ?? 0);
    setDemoMode(res.settings.demo_mode);
    setAssistantEnabled(res.settings.assistant_enabled);
    return { needsOnboarding: Boolean(res.needsOnboarding) };
  };

  const logout = async () => {
    hasCustomAdminSession = false;
    cachedGoogleAccessToken = null;
    setGoogleAccessToken(null);
    try {
      await callRpc('auth.logout');
    } catch {
      // Ignore
    }
    try {
      await signOut(auth);
    } catch {
      // Ignore
    }
    setAuthToken(null);
    setUser(null);
    setProfile(null);
    setCompany(null);
  };

  const needsOnboarding = Boolean(
    user && user.role === 'candidate' && user.status === 'onboarding'
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        company,
        creditBalance,
        needsOnboarding,
        demoMode,
        assistantEnabled,
        loading,
        googleAccessToken,
        refreshMe,
        loginWithGoogle,
        loginAsAdmin,
        claimAdminAccess,
        loginWithEmail,
        setupEmailPassword,
        completeEmailPasswordReset,
        connectGoogleSheets,
        clearGoogleSheetsToken,
        switchWorkspaceRole,
        logout,
        setProfile,
        setUser,
        setCreditBalance,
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
