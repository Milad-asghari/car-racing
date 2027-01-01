import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { CAR_MODELS, CarArchetype, MapId } from '../game/types';
import {
  DifficultyState,
  STARTER_COINS,
  buyCarWithCoins,
  createInitialDifficultyState,
  generateCode,
  getFreeStarterCarIds,
  getLevelFromXp,
  getWinsAtDifficulty,
  normalizeCode,
  normalizeDifficultyState,
  recordDifficultyWin,
} from '../game/progression';
import { auth } from './config';
import { UserProfile, ensureUserProfile, recordRaceProgress } from './gameService';

const LOCAL_ACCOUNTS_KEY = 'alpenglow_local_accounts_v2';
const ACTIVE_LOCAL_ID_KEY = 'alpenglow_active_local_id_v2';
const GUEST_PROGRESS_KEY = 'alpenglow_guest_profile_v2';

export interface LocalFriend {
  id: string;
  name: string;
  code: string;
  addedAt: number;
}

export interface LocalDriverData {
  xp: number;
  level: number;
  coins: number;
  wins: number;
  racesPlayed: number;
  ownedCars: string[];
  bestTimes: Record<string, number>;
  difficultyState: DifficultyState;
  friends: LocalFriend[];
  friendCode: string;
}

export interface LocalAccountRecord extends LocalDriverData {
  id: string;
  displayName: string;
  nameKey: string;
  hasPassword: boolean;
  passwordSalt?: string;
  passwordHash?: string;
  createdAt: number;
}

function defaultDriverData(): LocalDriverData {
  return {
    xp: 0,
    level: 1,
    coins: STARTER_COINS,
    wins: 0,
    racesPlayed: 0,
    ownedCars: getFreeStarterCarIds(),
    bestTimes: {},
    difficultyState: createInitialDifficultyState(),
    friends: [],
    friendCode: generateCode(8),
  };
}

function sanitizeName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, 24);
}

function nameToKey(raw: string): string {
  return sanitizeName(raw).toLowerCase();
}

function sanitizeOwnedCars(raw: unknown): string[] {
  const validIds = new Set(CAR_MODELS.map((m) => m.id));
  const list = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string' && validIds.has(x as CarArchetype)) : [];
  return Array.from(new Set([...getFreeStarterCarIds(), ...list]));
}

function sanitizeFriends(raw: unknown): LocalFriend[] {
  if (!Array.isArray(raw)) return [];
  const out: LocalFriend[] = [];
  for (const item of raw.slice(0, 50)) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const name = sanitizeName(String(o.name ?? ''));
    const code = normalizeCode(String(o.code ?? '')).slice(0, 12);
    if (name.length >= 2 && code.length >= 4) {
      out.push({
        id: String(o.id ?? `f_${code}`),
        name,
        code,
        addedAt: Number(o.addedAt ?? Date.now()),
      });
    }
  }
  return out;
}

function sanitizeBestTimes(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const n = Number(v);
    if (Number.isFinite(n) && n > 1 && n < 36000) {
      out[k.slice(0, 40)] = Number(n.toFixed(2));
    }
  }
  return out;
}

function normalizeDriverData(raw?: Partial<LocalDriverData> | null): LocalDriverData {
  const xp = Math.max(0, Math.min(10000000, Math.floor(Number(raw?.xp ?? 0) || 0)));
  const level = Math.max(1, getLevelFromXp(xp));
  const coins = Math.max(0, Math.min(10000000, Math.floor(raw?.coins === undefined ? STARTER_COINS : Number(raw.coins) || 0)));
  const wins = Math.max(0, Math.min(100000, Math.floor(Number(raw?.wins ?? 0) || 0)));
  const racesPlayed = Math.max(0, Math.min(200000, Math.floor(Number(raw?.racesPlayed ?? 0) || 0)));
  const rawCode = normalizeCode(String(raw?.friendCode ?? ''));
  return {
    xp,
    level,
    coins,
    wins,
    racesPlayed,
    ownedCars: sanitizeOwnedCars(raw?.ownedCars),
    bestTimes: sanitizeBestTimes(raw?.bestTimes),
    difficultyState: normalizeDifficultyState(raw?.difficultyState),
    friends: sanitizeFriends(raw?.friends),
    friendCode: rawCode.length >= 6 && rawCode.length <= 12 ? rawCode : generateCode(8),
  };
}

function loadGuestData(): LocalDriverData {
  try {
    const raw = window.localStorage.getItem(GUEST_PROGRESS_KEY);
    if (raw) {
      return normalizeDriverData(JSON.parse(raw) as Partial<LocalDriverData>);
    }
  } catch {
    // ignore storage errors
  }
  return defaultDriverData();
}

function saveGuestData(data: LocalDriverData): void {
  try {
    window.localStorage.setItem(GUEST_PROGRESS_KEY, JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

function loadLocalAccounts(): LocalAccountRecord[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is LocalAccountRecord => Boolean(x && typeof x === 'object' && (x as LocalAccountRecord).id))
      .map((a) => ({
        ...normalizeDriverData(a),
        id: String(a.id),
        displayName: sanitizeName(String(a.displayName ?? 'Driver')) || 'Driver',
        nameKey: nameToKey(String(a.displayName ?? 'driver')),
        hasPassword: Boolean(a.hasPassword && a.passwordHash && a.passwordSalt),
        passwordSalt: a.passwordSalt ? String(a.passwordSalt) : undefined,
        passwordHash: a.passwordHash ? String(a.passwordHash) : undefined,
        createdAt: Number(a.createdAt ?? Date.now()),
      }));
  } catch {
    return [];
  }
}

function saveLocalAccounts(list: LocalAccountRecord[]): void {
  try {
    window.localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

function loadActiveLocalId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_LOCAL_ID_KEY);
  } catch {
    return null;
  }
}

function saveActiveLocalId(id: string | null): void {
  try {
    if (id) window.localStorage.setItem(ACTIVE_LOCAL_ID_KEY, id);
    else window.localStorage.removeItem(ACTIVE_LOCAL_ID_KEY);
  } catch {
    // ignore storage errors
  }
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashPassword(password: string, saltHex: string): Promise<string> {
  const input = new TextEncoder().encode(`${saltHex}:${password}`);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', input);
    return bytesToHex(new Uint8Array(digest));
  }
  // Fallback deterministic mixing if Web Crypto is unavailable
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    h1 ^= input[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= input[i] + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function createSaltHex(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytesToHex(bytes);
}

function encodeSaveCode(data: LocalDriverData & { displayName: string }): string {
  const payload = JSON.stringify({
    v: 2,
    n: data.displayName,
    xp: data.xp,
    c: data.coins,
    w: data.wins,
    r: data.racesPlayed,
    o: data.ownedCars,
    d: data.difficultyState,
    f: data.friends,
    fc: data.friendCode,
    bt: data.bestTimes,
  });
  const bytes = new TextEncoder().encode(payload);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return `AGP2-${btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

function decodeSaveCode(raw: string): (LocalDriverData & { displayName: string }) | null {
  try {
    const trimmed = raw.trim();
    const b64 = trimmed.startsWith('AGP2-') ? trimmed.slice(5) : trimmed;
    const padded = b64.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      ...normalizeDriverData({
        xp: Number(parsed.xp ?? 0),
        coins: parsed.c === undefined ? STARTER_COINS : Number(parsed.c),
        wins: Number(parsed.w ?? 0),
        racesPlayed: Number(parsed.r ?? 0),
        ownedCars: parsed.o as string[] | undefined,
        difficultyState: parsed.d as DifficultyState | undefined,
        friends: parsed.f as LocalFriend[] | undefined,
        friendCode: String(parsed.fc ?? ''),
        bestTimes: parsed.bt as Record<string, number> | undefined,
      }),
      displayName: sanitizeName(String(parsed.n ?? 'Driver')) || 'Driver',
    };
  } catch {
    return null;
  }
}

export function formatAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'That email is already registered for Cloud Sync. Sign in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password.';
    case 'auth/network-request-failed':
      return 'Cloud Sync could not connect from your network. Use a Quick Driver Account — it saves offline with zero errors.';
    case 'auth/operation-not-allowed':
      return 'Cloud Email sign-in is disabled on this server. Use a Quick Driver Account instead — works everywhere offline.';
    case 'auth/unauthorized-domain':
      return 'Cloud Sync is not enabled on this domain yet. Use a Quick Driver Account — works everywhere with no errors.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return err instanceof Error ? err.message : 'Something went wrong. Please try again.';
  }
}

export interface SaveRaceResultOutput {
  prevLevel: number;
  nextLevel: number;
  prevXp: number;
  nextXp: number;
  coinsEarned: number;
  unlockedNextDifficulty: number | null;
  winsAtDifficulty: number;
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  localAccount: LocalAccountRecord | null;
  localAccounts: LocalAccountRecord[];
  guestProgress: LocalDriverData;
  authReady: boolean;
  isCloudSignedIn: boolean;
  accountMode: 'cloud' | 'local' | 'guest';
  displayName: string;
  friendCode: string;
  coins: number;
  effectiveXp: number;
  effectiveLevel: number;
  effectiveWins: number;
  effectiveRacesPlayed: number;
  effectiveOwnedCars: string[];
  effectiveUnlockedCars: string[]; // alias for owned cars
  difficultyState: DifficultyState;
  localFriends: LocalFriend[];
  bestTimes: Record<string, number>;
  // Offline-safe Quick Driver Accounts (works everywhere incl. Iran)
  createLocalAccount: (name: string, password?: string) => Promise<{ ok: boolean; error?: string }>;
  signInLocalAccount: (name: string, password?: string) => Promise<{ ok: boolean; error?: string }>;
  switchToGuest: () => void;
  exportSaveCode: () => string;
  importSaveCode: (raw: string) => { ok: boolean; message: string };
  // Local Friends
  addLocalFriend: (rawName: string, rawCode?: string) => { ok: boolean; message: string };
  removeLocalFriend: (id: string) => void;
  // Garage Coin Purchases
  buyCar: (modelId: CarArchetype) => { ok: boolean; message: string };
  // Race completion
  saveRaceResult: (params: {
    xpEarned: number;
    coinsEarned: number;
    won: boolean;
    difficultyLevel: number;
    mapId: MapId;
    finishTime: number;
  }) => Promise<SaveRaceResultOutput>;
  // Optional Firebase Cloud Sync
  signUpWithEmail: (email: string, password: string, displayName: string) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  signOutUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [localAccounts, setLocalAccounts] = useState<LocalAccountRecord[]>(() => loadLocalAccounts());
  const [activeLocalId, setActiveLocalId] = useState<string | null>(() => loadActiveLocalId());
  const [guestProgress, setGuestProgress] = useState<LocalDriverData>(() => loadGuestData());
  const [authReady, setAuthReady] = useState(false);

  const localAccount = localAccounts.find((a) => a.id === activeLocalId) ?? null;

  useEffect(() => {
    // Immediately mark ready if Firebase is blocked/slow in restricted regions
    const readyTimer = window.setTimeout(() => setAuthReady(true), 1200);
    let unsub: (() => void) | undefined;
    try {
      unsub = onAuthStateChanged(
        auth,
        async (nextUser) => {
          setUser(nextUser);
          if (nextUser) {
            try {
              const loaded = await ensureUserProfile(nextUser);
              setProfile(loaded);
            } catch (err) {
              console.warn('Cloud profile skipped (offline/restricted):', err);
            }
          } else {
            setProfile(null);
          }
          setAuthReady(true);
          window.clearTimeout(readyTimer);
        },
        () => {
          setAuthReady(true);
          window.clearTimeout(readyTimer);
        },
      );
    } catch {
      setAuthReady(true);
      window.clearTimeout(readyTimer);
    }
    return () => {
      window.clearTimeout(readyTimer);
      unsub?.();
    };
  }, []);

  const persistDriverMutation = useCallback(
    (updater: (current: LocalDriverData) => LocalDriverData) => {
      if (localAccount) {
        setLocalAccounts((prev) => {
          const next = prev.map((acc) => {
            if (acc.id !== localAccount.id) return acc;
            const updated = updater(acc);
            return { ...acc, ...updated };
          });
          saveLocalAccounts(next);
          return next;
        });
      } else {
        setGuestProgress((prev) => {
          const next = updater(prev);
          saveGuestData(next);
          return next;
        });
      }
    },
    [localAccount],
  );

  const createLocalAccount = useCallback(
    async (rawName: string, password?: string): Promise<{ ok: boolean; error?: string }> => {
      const displayName = sanitizeName(rawName);
      if (displayName.length < 2) {
        return { ok: false, error: 'Enter a driver name (at least 2 characters).' };
      }
      const key = nameToKey(displayName);
      if (localAccounts.some((a) => a.nameKey === key)) {
        return { ok: false, error: `Driver "${displayName}" already exists on this device. Switch to Sign In.` };
      }
      const pw = (password ?? '').trim();
      let hasPassword = false;
      let passwordSalt: string | undefined;
      let passwordHash: string | undefined;
      if (pw.length > 0) {
        if (pw.length < 4) {
          return { ok: false, error: 'Optional password must be at least 4 characters (or leave blank).' };
        }
        hasPassword = true;
        passwordSalt = createSaltHex();
        passwordHash = await hashPassword(pw, passwordSalt);
      }

      // Carry over current guest progress into the newly created Driver Account!
      const baseData = normalizeDriverData(guestProgress);
      const record: LocalAccountRecord = {
        ...baseData,
        id: `drv_${Date.now().toString(36)}_${generateCode(4).toLowerCase()}`,
        displayName,
        nameKey: key,
        hasPassword,
        passwordSalt,
        passwordHash,
        createdAt: Date.now(),
      };
      const nextList = [...localAccounts, record];
      setLocalAccounts(nextList);
      saveLocalAccounts(nextList);
      setActiveLocalId(record.id);
      saveActiveLocalId(record.id);
      return { ok: true };
    },
    [localAccounts, guestProgress],
  );

  const signInLocalAccount = useCallback(
    async (rawName: string, password?: string): Promise<{ ok: boolean; error?: string }> => {
      const key = nameToKey(rawName);
      const found = localAccounts.find((a) => a.nameKey === key);
      if (!found) {
        return { ok: false, error: 'No driver found with that name on this device. Try Create Account.' };
      }
      if (found.hasPassword && found.passwordSalt && found.passwordHash) {
        const computed = await hashPassword((password ?? '').trim(), found.passwordSalt);
        if (computed !== found.passwordHash) {
          return { ok: false, error: 'Incorrect password for that driver profile.' };
        }
      }
      setActiveLocalId(found.id);
      saveActiveLocalId(found.id);
      return { ok: true };
    },
    [localAccounts],
  );

  const switchToGuest = useCallback(() => {
    setActiveLocalId(null);
    saveActiveLocalId(null);
  }, []);

  const exportSaveCode = useCallback((): string => {
    const base: LocalDriverData = localAccount ?? guestProgress;
    const name = profile?.displayName ?? localAccount?.displayName ?? 'Driver';
    return encodeSaveCode({
      ...base,
      xp: profile ? Math.max(profile.xp, base.xp) : base.xp,
      level: profile ? Math.max(profile.level, base.level) : base.level,
      ownedCars: profile ? Array.from(new Set([...base.ownedCars, ...profile.unlockedCars])) : base.ownedCars,
      displayName: name,
    });
  }, [localAccount, guestProgress, profile]);

  const importSaveCode = useCallback(
    (raw: string): { ok: boolean; message: string } => {
      const decoded = decodeSaveCode(raw);
      if (!decoded) {
        return { ok: false, message: 'Invalid backup code. Copy the full AGP2-... code and try again.' };
      }
      const { displayName, ...data } = decoded;
      if (localAccount) {
        persistDriverMutation(() => data);
        return { ok: true, message: `Restored progress for ${displayName} (${data.coins} coins, ${data.xp} XP)!` };
      }
      const record: LocalAccountRecord = {
        ...data,
        id: `drv_${Date.now().toString(36)}_${generateCode(4).toLowerCase()}`,
        displayName,
        nameKey: nameToKey(displayName),
        hasPassword: false,
        createdAt: Date.now(),
      };
      const filtered = localAccounts.filter((a) => a.nameKey !== record.nameKey);
      const nextList = [...filtered, record];
      setLocalAccounts(nextList);
      saveLocalAccounts(nextList);
      setActiveLocalId(record.id);
      saveActiveLocalId(record.id);
      return { ok: true, message: `Loaded ${displayName} (${data.coins} coins, ${data.xp} XP)!` };
    },
    [localAccount, localAccounts, persistDriverMutation],
  );

  const addLocalFriend = useCallback(
    (rawName: string, rawCode?: string): { ok: boolean; message: string } => {
      const cleanName = sanitizeName(rawName);
      if (cleanName.length < 2) {
        return { ok: false, message: 'Enter a friend name or code (at least 2 chars).' };
      }
      const maybeCode = normalizeCode(rawCode || (rawName.match(/^[A-Za-z0-9]{6,10}$/) ? rawName : '')).slice(0, 12);
      const code = maybeCode.length >= 6 ? maybeCode : generateCode(8);
      const currentFriends = (localAccount ?? guestProgress).friends;
      if (currentFriends.some((f) => f.code === code || f.name.toLowerCase() === cleanName.toLowerCase())) {
        return { ok: false, message: `${cleanName} is already on your friends list.` };
      }
      const nextFriend: LocalFriend = {
        id: `fr_${Date.now().toString(36)}_${generateCode(4).toLowerCase()}`,
        name: cleanName,
        code,
        addedAt: Date.now(),
      };
      persistDriverMutation((cur) => ({
        ...cur,
        friends: [nextFriend, ...cur.friends].slice(0, 50),
      }));
      return { ok: true, message: `Added ${cleanName} to your Friends list!` };
    },
    [localAccount, guestProgress, persistDriverMutation],
  );

  const removeLocalFriend = useCallback(
    (id: string) => {
      persistDriverMutation((cur) => ({
        ...cur,
        friends: cur.friends.filter((f) => f.id !== id),
      }));
    },
    [persistDriverMutation],
  );

  const activeData: LocalDriverData = localAccount ?? guestProgress;
  const effectiveXp = profile ? Math.max(profile.xp, activeData.xp) : activeData.xp;
  const effectiveLevel = Math.max(1, getLevelFromXp(effectiveXp));
  const coins = activeData.coins;
  const effectiveWins = profile ? Math.max(profile.wins, activeData.wins) : activeData.wins;
  const effectiveRacesPlayed = profile ? Math.max(profile.racesPlayed, activeData.racesPlayed) : activeData.racesPlayed;
  const effectiveOwnedCars = profile
    ? Array.from(new Set([...getFreeStarterCarIds(), ...activeData.ownedCars, ...profile.unlockedCars]))
    : activeData.ownedCars;
  const difficultyState = activeData.difficultyState;
  const localFriends = activeData.friends;
  const friendCode = profile?.friendCode || activeData.friendCode;
  const bestTimes = { ...activeData.bestTimes, ...(profile?.bestTimes ?? {}) };

  const buyCar = useCallback(
    (modelId: CarArchetype): { ok: boolean; message: string } => {
      const model = CAR_MODELS.find((m) => m.id === modelId);
      if (!model) return { ok: false, message: 'Car not found.' };
      const res = buyCarWithCoins(model, coins, effectiveOwnedCars);
      if (!res.ok) {
        return { ok: false, message: res.reason ?? 'Could not purchase car.' };
      }
      persistDriverMutation((cur) => ({
        ...cur,
        coins: res.coins,
        ownedCars: res.ownedCars,
      }));
      return { ok: true, message: `Purchased ${model.name}! Ready to race.` };
    },
    [coins, effectiveOwnedCars, persistDriverMutation],
  );

  const saveRaceResult = useCallback(
    async (params: {
      xpEarned: number;
      coinsEarned: number;
      won: boolean;
      difficultyLevel: number;
      mapId: MapId;
      finishTime: number;
    }): Promise<SaveRaceResultOutput> => {
      const prevXp = effectiveXp;
      const prevLevel = effectiveLevel;
      const safeXpDelta = Math.max(0, Math.round(params.xpEarned));
      const safeCoinsDelta = Math.max(0, Math.round(params.coinsEarned));

      let unlockedNextDifficulty: number | null = null;
      let winsAtDifficulty = getWinsAtDifficulty(difficultyState, params.difficultyLevel);

      let nextDifficultyState = difficultyState;
      if (params.won) {
        const diffRes = recordDifficultyWin(difficultyState, params.difficultyLevel);
        nextDifficultyState = diffRes.nextState;
        unlockedNextDifficulty = diffRes.unlockedNextLevel;
        winsAtDifficulty = diffRes.winsNow;
      }

      const nextXp = prevXp + safeXpDelta;
      const nextLevel = Math.max(prevLevel, getLevelFromXp(nextXp));

      persistDriverMutation((cur) => {
        const nextBest = { ...cur.bestTimes };
        const existing = nextBest[params.mapId];
        if (!existing || params.finishTime < existing) {
          nextBest[params.mapId] = Number(params.finishTime.toFixed(2));
        }
        return {
          ...cur,
          xp: nextXp,
          level: nextLevel,
          coins: cur.coins + safeCoinsDelta,
          wins: cur.wins + (params.won ? 1 : 0),
          racesPlayed: cur.racesPlayed + 1,
          difficultyState: nextDifficultyState,
          bestTimes: nextBest,
        };
      });

      // Best-effort cloud sync when signed into optional Firebase Cloud Sync
      if (user && profile) {
        try {
          const updated = await recordRaceProgress(profile, {
            xpEarned: safeXpDelta,
            won: params.won,
            mapId: params.mapId,
            finishTime: params.finishTime,
            ownedCars: effectiveOwnedCars,
          });
          setProfile(updated);
        } catch (err) {
          console.warn('Cloud sync skipped after race:', err);
        }
      }

      return {
        prevLevel,
        nextLevel,
        prevXp,
        nextXp,
        coinsEarned: safeCoinsDelta,
        unlockedNextDifficulty,
        winsAtDifficulty,
      };
    },
    [effectiveXp, effectiveLevel, difficultyState, persistDriverMutation, user, profile, effectiveOwnedCars],
  );

  // Optional Cloud Sync methods
  const signUpWithEmail = useCallback(async (email: string, password: string, name: string) => {
    const trimmedName = sanitizeName(name) || 'Driver';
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

  const resetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const signOutUser = useCallback(async () => {
    try {
      await signOut(auth);
    } catch {
      // ignore if offline
    }
    setProfile(null);
  }, []);

  const accountMode: 'cloud' | 'local' | 'guest' =
    user && profile ? 'cloud' : localAccount ? 'local' : 'guest';
  const displayName =
    profile?.displayName ?? localAccount?.displayName ?? 'Guest Driver';

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        localAccount,
        localAccounts,
        guestProgress,
        authReady,
        isCloudSignedIn: Boolean(user && profile),
        accountMode,
        displayName,
        friendCode,
        coins,
        effectiveXp,
        effectiveLevel,
        effectiveWins,
        effectiveRacesPlayed,
        effectiveOwnedCars,
        effectiveUnlockedCars: effectiveOwnedCars,
        difficultyState,
        localFriends,
        bestTimes,
        createLocalAccount,
        signInLocalAccount,
        switchToGuest,
        exportSaveCode,
        importSaveCode,
        addLocalFriend,
        removeLocalFriend,
        buyCar,
        saveRaceResult,
        signUpWithEmail,
        signInWithEmail,
        resetPassword,
        signOutUser,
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
