import { User } from 'firebase/auth';
import {
  Unsubscribe,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { CarArchetype, MapId, RaceMode, RemoteRacerState } from '../game/types';
import {
  generateCode,
  getFreeStarterCarIds,
  getLevelFromXp,
  getPairId,
  normalizeCode,
} from '../game/progression';
import { OperationType, db, handleFirestoreError } from './config';

export interface UserProfile {
  uid: string;
  displayName: string;
  friendCode: string;
  xp: number;
  level: number;
  wins: number;
  racesPlayed: number;
  unlockedCars: string[];
  bestTimes: Record<string, number>;
}

export interface FriendRequestDoc {
  id: string;
  fromUid: string;
  fromName: string;
  toUid: string;
  toName: string;
  status: 'pending' | 'accepted' | 'declined';
}

export interface FriendshipDoc {
  id: string;
  members: string[];
  memberNames: Record<string, string>;
}

export interface RaceRoomDoc {
  id: string;
  hostUid: string;
  inviteCode: string;
  mapId: MapId;
  mode: Exclude<RaceMode, 'solo'>;
  status: 'waiting' | 'countdown' | 'racing' | 'finished';
  memberUids: string[];
  startTimeMs: number;
}

function sanitizeDisplayName(raw: string, fallback = 'Driver'): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 24);
  if (cleaned.length >= 2) return cleaned;
  return fallback;
}

function parseProfile(data: Record<string, unknown>, uid: string): UserProfile {
  return {
    uid,
    displayName: String(data.displayName ?? 'Driver'),
    friendCode: String(data.friendCode ?? ''),
    xp: Number(data.xp ?? 0),
    level: Math.max(1, Number(data.level ?? 1)),
    wins: Number(data.wins ?? 0),
    racesPlayed: Number(data.racesPlayed ?? 0),
    unlockedCars: Array.isArray(data.unlockedCars)
      ? (data.unlockedCars as string[]).filter((c) => typeof c === 'string')
      : ['gt', 'rally'],
    bestTimes:
      data.bestTimes && typeof data.bestTimes === 'object'
        ? (data.bestTimes as Record<string, number>)
        : {},
  };
}

export async function ensureUserProfile(
  user: User,
  preferredDisplayName?: string,
): Promise<UserProfile> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return parseProfile(snap.data() as Record<string, unknown>, user.uid);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const emailFallback = user.email ? user.email.split('@')[0] : 'Driver';
  const displayName = sanitizeDisplayName(
    preferredDisplayName || user.displayName || emailFallback,
    'Driver',
  );
  const friendCode = generateCode(8);
  const batch = writeBatch(db);
  batch.set(userRef, {
    uid: user.uid,
    displayName,
    friendCode,
    xp: 0,
    level: 1,
    wins: 0,
    racesPlayed: 0,
    unlockedCars: ['gt', 'rally'],
    bestTimes: {},
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'users', user.uid, 'private', 'account'), {
    uid: user.uid,
    email: (user.email ?? 'player@local').slice(0, 254),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'friendCodes', friendCode), {
    uid: user.uid,
    displayName,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  return {
    uid: user.uid,
    displayName,
    friendCode,
    xp: 0,
    level: 1,
    wins: 0,
    racesPlayed: 0,
    unlockedCars: ['gt', 'rally'],
    bestTimes: {},
  };
}

export async function recordRaceProgress(
  profile: UserProfile,
  params: {
    xpEarned: number;
    won: boolean;
    mapId: MapId;
    finishTime: number;
    ownedCars?: string[];
  },
): Promise<UserProfile> {
  const clampedDelta = Math.max(0, Math.min(2500, Math.round(params.xpEarned)));
  const nextXp = profile.xp + clampedDelta;
  const nextLevel = Math.max(profile.level, getLevelFromXp(nextXp));
  const nextWins = profile.wins + (params.won ? 1 : 0);
  const nextRaces = profile.racesPlayed + 1;
  const unlockedSet = new Set<string>([
    ...getFreeStarterCarIds(),
    ...profile.unlockedCars,
    ...(params.ownedCars ?? []),
  ]);
  const nextUnlocked = Array.from(unlockedSet).slice(0, 12);

  const nextBestTimes = { ...profile.bestTimes };
  const prevBest = nextBestTimes[params.mapId];
  if (!prevBest || params.finishTime < prevBest) {
    nextBestTimes[params.mapId] = Number(params.finishTime.toFixed(2));
  }

  const userPath = `users/${profile.uid}`;
  try {
    await updateDoc(doc(db, 'users', profile.uid), {
      xp: nextXp,
      level: nextLevel,
      wins: nextWins,
      racesPlayed: nextRaces,
      unlockedCars: nextUnlocked,
      bestTimes: nextBestTimes,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }

  return {
    ...profile,
    xp: nextXp,
    level: nextLevel,
    wins: nextWins,
    racesPlayed: nextRaces,
    unlockedCars: nextUnlocked,
    bestTimes: nextBestTimes,
  };
}

export async function lookupUserByFriendCode(
  rawCode: string,
): Promise<{ uid: string; displayName: string } | null> {
  const code = normalizeCode(rawCode);
  if (code.length < 6 || code.length > 12) return null;
  const path = `friendCodes/${code}`;
  try {
    const snap = await getDoc(doc(db, 'friendCodes', code));
    if (!snap.exists()) return null;
    const d = snap.data() as Record<string, unknown>;
    return {
      uid: String(d.uid ?? ''),
      displayName: String(d.displayName ?? 'Driver'),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function sendFriendRequestByCode(
  me: UserProfile,
  rawCode: string,
): Promise<{ ok: boolean; message: string }> {
  const found = await lookupUserByFriendCode(rawCode);
  if (!found || !found.uid) {
    return { ok: false, message: 'No driver found with that friend code.' };
  }
  if (found.uid === me.uid) {
    return { ok: false, message: 'You cannot add yourself as a friend.' };
  }

  const pairId = getPairId(me.uid, found.uid);
  const friendRef = doc(db, 'friendships', pairId);
  try {
    const existingFriend = await getDoc(friendRef);
    if (existingFriend.exists()) {
      return { ok: false, message: `You are already friends with ${found.displayName}.` };
    }
  } catch {
    // Non-member get returns permission-denied; treat as not yet friends
  }

  const reqPath = `friendRequests/${pairId}`;
  try {
    await setDoc(doc(db, 'friendRequests', pairId), {
      fromUid: me.uid,
      fromName: me.displayName,
      toUid: found.uid,
      toName: found.displayName,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { ok: true, message: `Friend request sent to ${found.displayName}!` };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('permission')) {
      return { ok: false, message: 'A request already exists for that driver.' };
    }
    handleFirestoreError(error, OperationType.CREATE, reqPath);
  }
}

export async function respondToFriendRequest(
  req: FriendRequestDoc,
  accept: boolean,
): Promise<void> {
  const reqRef = doc(db, 'friendRequests', req.id);
  const batch = writeBatch(db);
  batch.update(reqRef, {
    status: accept ? 'accepted' : 'declined',
    updatedAt: serverTimestamp(),
  });
  if (accept) {
    const members = [req.fromUid, req.toUid].sort();
    batch.set(doc(db, 'friendships', req.id), {
      members,
      memberNames: {
        [req.fromUid]: req.fromName,
        [req.toUid]: req.toName,
      },
      createdAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `friendRequests/${req.id}`);
  }
}

export async function removeFriendship(pairId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'friendships', pairId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `friendships/${pairId}`);
  }
}

export function subscribeIncomingFriendRequests(
  uid: string,
  onData: (items: FriendRequestDoc[]) => void,
): Unsubscribe {
  const path = 'friendRequests';
  const q = query(collection(db, path), where('toUid', '==', uid), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const items: FriendRequestDoc[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        if (d.status === 'pending') {
          items.push({
            id: docSnap.id,
            fromUid: String(d.fromUid),
            fromName: String(d.fromName),
            toUid: String(d.toUid),
            toName: String(d.toName),
            status: 'pending',
          });
        }
      });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeFriendships(
  uid: string,
  onData: (items: FriendshipDoc[]) => void,
): Unsubscribe {
  const path = 'friendships';
  const q = query(collection(db, path), where('members', 'array-contains', uid), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const items: FriendshipDoc[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        items.push({
          id: docSnap.id,
          members: Array.isArray(d.members) ? (d.members as string[]) : [],
          memberNames:
            d.memberNames && typeof d.memberNames === 'object'
              ? (d.memberNames as Record<string, string>)
              : {},
        });
      });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

// -----------------------------------------------------------------------------
// Real-time Multiplayer Race Rooms (Firestore rooms + racers subcollection)
// -----------------------------------------------------------------------------
export async function createRaceRoom(
  hostUid: string,
  mapId: MapId,
  mode: Exclude<RaceMode, 'solo'>,
): Promise<RaceRoomDoc> {
  const inviteCode = generateCode(6);
  const raceId = `r_${Date.now().toString(36)}_${generateCode(6).toLowerCase()}`;
  const batch = writeBatch(db);
  batch.set(doc(db, 'races', raceId), {
    hostUid,
    inviteCode,
    mapId,
    mode,
    status: 'waiting',
    memberUids: [hostUid],
    startTimeMs: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'raceCodes', inviteCode), {
    raceId,
    hostUid,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `races/${raceId}`);
  }
  return {
    id: raceId,
    hostUid,
    inviteCode,
    mapId,
    mode,
    status: 'waiting',
    memberUids: [hostUid],
    startTimeMs: 0,
  };
}

export async function joinRaceRoomByCode(
  rawCode: string,
  uid: string,
): Promise<{ room: RaceRoomDoc | null; error?: string }> {
  const code = normalizeCode(rawCode);
  if (code.length < 6 || code.length > 8) {
    return { room: null, error: 'Enter a valid 6-character room code.' };
  }
  let raceId = '';
  try {
    const codeSnap = await getDoc(doc(db, 'raceCodes', code));
    if (!codeSnap.exists()) {
      return { room: null, error: 'Room code not found.' };
    }
    raceId = String((codeSnap.data() as Record<string, unknown>).raceId ?? '');
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `raceCodes/${code}`);
  }

  const raceRef = doc(db, 'races', raceId);
  try {
    const raceSnap = await getDoc(raceRef);
    if (!raceSnap.exists()) {
      return { room: null, error: 'Race room is no longer available.' };
    }
    const d = raceSnap.data() as Record<string, unknown>;
    const memberUids = Array.isArray(d.memberUids) ? (d.memberUids as string[]) : [];
    const status = String(d.status ?? 'waiting') as RaceRoomDoc['status'];
    if (!memberUids.includes(uid)) {
      if (status !== 'waiting') {
        return { room: null, error: 'That race has already started.' };
      }
      if (memberUids.length >= 4) {
        return { room: null, error: 'That race room is full (4/4).' };
      }
      await updateDoc(raceRef, {
        memberUids: arrayUnion(uid),
        updatedAt: serverTimestamp(),
      });
      memberUids.push(uid);
    }
    return {
      room: {
        id: raceId,
        hostUid: String(d.hostUid),
        inviteCode: String(d.inviteCode),
        mapId: d.mapId as MapId,
        mode: d.mode as Exclude<RaceMode, 'solo'>,
        status,
        memberUids,
        startTimeMs: Number(d.startTimeMs ?? 0),
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `races/${raceId}`);
  }
}

export async function updateRaceRoom(
  raceId: string,
  patch: Partial<Pick<RaceRoomDoc, 'mapId' | 'mode' | 'status' | 'startTimeMs'>>,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'races', raceId), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `races/${raceId}`);
  }
}

export async function leaveRaceRoom(raceId: string, uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'races', raceId), {
      memberUids: arrayRemove(uid),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore if room was already deleted or closed
  }
}

export async function publishRacerState(
  raceId: string,
  state: RemoteRacerState,
): Promise<void> {
  const path = `races/${raceId}/racers/${state.uid}`;
  try {
    await setDoc(doc(db, 'races', raceId, 'racers', state.uid), {
      uid: state.uid,
      name: state.name.slice(0, 24),
      modelId: state.modelId as CarArchetype,
      liveryId: state.liveryId.slice(0, 24),
      x: Math.max(-2000, Math.min(2000, Number(state.x.toFixed(2)))),
      y: Math.max(-200, Math.min(1000, Number(state.y.toFixed(2)))),
      z: Math.max(-2000, Math.min(2000, Number(state.z.toFixed(2)))),
      yaw: Math.max(-100, Math.min(100, Number(state.yaw.toFixed(3)))),
      speed: Math.max(-50, Math.min(160, Number(state.speed.toFixed(2)))),
      lap: Math.max(1, Math.min(10, Math.floor(state.lap))),
      progress: Math.max(-500, Math.min(50000, Number(state.progress.toFixed(1)))),
      finished: Boolean(state.finished),
      finishTime: Math.max(0, Math.min(36000, Number(state.finishTime.toFixed(2)))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    // Do not crash gameplay loop on transient telemetry network blips
    console.warn('Telemetry sync skipped:', path, error instanceof Error ? error.message : String(error));
  }
}

export function subscribeRaceRoom(
  raceId: string,
  onData: (room: RaceRoomDoc | null) => void,
): Unsubscribe {
  const path = `races/${raceId}`;
  return onSnapshot(
    doc(db, 'races', raceId),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data() as Record<string, unknown>;
      onData({
        id: snap.id,
        hostUid: String(d.hostUid),
        inviteCode: String(d.inviteCode),
        mapId: d.mapId as MapId,
        mode: d.mode as Exclude<RaceMode, 'solo'>,
        status: d.status as RaceRoomDoc['status'],
        memberUids: Array.isArray(d.memberUids) ? (d.memberUids as string[]) : [],
        startTimeMs: Number(d.startTimeMs ?? 0),
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    },
  );
}

export function subscribeRaceRacers(
  raceId: string,
  onData: (racers: RemoteRacerState[]) => void,
): Unsubscribe {
  const path = `races/${raceId}/racers`;
  const q = query(collection(db, path), limit(8));
  return onSnapshot(
    q,
    (snap) => {
      const racers: RemoteRacerState[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        racers.push({
          uid: String(d.uid),
          name: String(d.name ?? 'Friend'),
          modelId: (d.modelId as CarArchetype) ?? 'gt',
          liveryId: String(d.liveryId ?? 'midnight'),
          x: Number(d.x ?? 0),
          y: Number(d.y ?? 18),
          z: Number(d.z ?? 0),
          yaw: Number(d.yaw ?? 0),
          speed: Number(d.speed ?? 0),
          lap: Number(d.lap ?? 1),
          progress: Number(d.progress ?? 0),
          finished: Boolean(d.finished),
          finishTime: Number(d.finishTime ?? 0),
        });
      });
      onData(racers);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}
