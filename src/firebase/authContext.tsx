import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { MapId } from '../game/types';
import { getLevelFromXp, getUnlockedCarIdsForLevel } from '../game/progression';
import { auth, googleProvider } from './config';
import { UserProfile, ensureUserProfile, recordRaceProgress } from './gameService';

const GUEST_PROGRESS_KEY = 'alpenglow_guest_profile_v1';

export interface GuestProgress {
  xp: number;
  level: number;
  wins: number;
  racesPlayed: number;
  unlockedCars: string[];
  bestTimes: Record<string, number>;
}

function loadGuestProgress(): GuestProgress {
  try {
    const raw = window.localStorage.getItem(GUEST_PROGRESS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<GuestProgress>;
      const xp = Number(p.xp ?? 0);
      const level = Math.max(1, getLevelFromXp(xp));
      return {
        xp,
        level,
        wins: Number(p.wins ?? 0),
        racesPlayed: Number(p.racesPlayed ?? 0),
        unlockedCars: getUnlockedCarIdsForLevel(level),
        bestTimes: p.bestTimes && typeof p.bestTimes === 'object' ? p.bestTimes : {},
      };
    }
  } catch {
    // ignore storage errors
  }
  return { xp: 0, level: 1, wins: 0, racesPlayed: 0, unlockedCars: ['gt', 'rally'], bestTimes: {} };
}

function saveGuestProgress(g: GuestProgress): void {
  try {
    window.localStorage.setItem(GUEST_PROGRESS_KEY, JSON.stringify(g));
  } catch {
    // ignore storage errors
  }
}

export function formatAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'That email is already registered. Try signing in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in the Firebase Console. Enable it under Authentication → Sign-in method.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  guestProgress: GuestProgress;
  authReady: boolean;
  effectiveXp: number;
  effectiveLevel: number;
  effectiveUnlockedCars: string[];
  displayName: string;
  signUpWithEmail: (email: string, password: string, displayName: string) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  signOutUser: () => Promise<void>;
  saveRaceResult: (params: {
    xpEarned: number;
    won: boolean;
    mapId: MapId;
    finishTime: number;
  }) => Promise<{ prevLevel: number; nextLevel: number }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [guestProgress, setGuestProgress] = useState<GuestProgress>(() => loadGuestProgress());
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          const loaded = await ensureUserProfile(nextUser);
          setProfile(loaded);
        } catch (err) {
          console.error('Failed to load player profile:', err);
        }
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const signUpWithEmail = useCallback(async (email: string, password: string, name: string) => {
    const trimmedName = name.trim().slice(0, 24) || 'Driver';
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    await updateProfile(cred.user, { displayName: trimmedName });
    const created = await ensureUserProfile(cred.user, trimmedName);
    setProfile(created);
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    const loaded = await ensureUserProfile(cred.user);
    setProfile(loaded);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const cred = await signInWithPopup(auth, googleProvider);
    const loaded = await ensureUserProfile(cred.user);
    setProfile(loaded);
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
    setProfile(null);
  }, []);

  const saveRaceResult = useCallback(
    async (params: { xpEarned: number; won: boolean; mapId: MapId; finishTime: number }) => {
      if (user && profile) {
        const prevLevel = profile.level;
        const updated = await recordRaceProgress(profile, params);
        setProfile(updated);
        return { prevLevel, nextLevel: updated.level };
      }
      // Guest fallback keeps local session XP without faking cloud sync
      const prevLevel = guestProgress.level;
      const nextXp = guestProgress.xp + Math.max(0, Math.round(params.xpEarned));
      const nextLevel = Math.max(prevLevel, getLevelFromXp(nextXp));
      const nextBestTimes = { ...guestProgress.bestTimes };
      const prevBest = nextBestTimes[params.mapId];
      if (!prevBest || params.finishTime < prevBest) {
        nextBestTimes[params.mapId] = Number(params.finishTime.toFixed(2));
      }
      const nextGuest: GuestProgress = {
        xp: nextXp,
        level: nextLevel,
        wins: guestProgress.wins + (params.won ? 1 : 0),
        racesPlayed: guestProgress.racesPlayed + 1,
        unlockedCars: getUnlockedCarIdsForLevel(nextLevel),
        bestTimes: nextBestTimes,
      };
      setGuestProgress(nextGuest);
      saveGuestProgress(nextGuest);
      return { prevLevel, nextLevel };
    },
    [user, profile, guestProgress],
  );

  const effectiveXp = profile ? profile.xp : guestProgress.xp;
  const effectiveLevel = profile ? profile.level : guestProgress.level;
  const effectiveUnlockedCars = profile ? profile.unlockedCars : guestProgress.unlockedCars;
  const displayName = profile ? profile.displayName : 'Guest Driver';

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        guestProgress,
        authReady,
        effectiveXp,
        effectiveLevel,
        effectiveUnlockedCars,
        displayName,
        signUpWithEmail,
        signInWithEmail,
        signInWithGoogle,
        resetPassword,
        signOutUser,
        saveRaceResult,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
