import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Flag,
  Swords,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../firebase/authContext';
import {
  FriendRequestDoc,
  FriendshipDoc,
  RaceRoomDoc,
  createRaceRoom,
  joinRaceRoomByCode,
  leaveRaceRoom,
  removeFriendship,
  respondToFriendRequest,
  sendFriendRequestByCode,
  subscribeFriendships,
  subscribeIncomingFriendRequests,
  updateRaceRoom,
} from '../firebase/gameService';
import { MapId, RaceMode, TRACK_MAPS } from '../game/types';
import { isMapUnlocked } from '../game/progression';

interface SocialModalProps {
  open: boolean;
  onClose: () => void;
  onOpenAuth: () => void;
  activeRoom: RaceRoomDoc | null;
  onRoomChange: (room: RaceRoomDoc | null) => void;
  onLaunchMultiplayer: (room: RaceRoomDoc) => void;
}

export function SocialModal({
  open,
  onClose,
  onOpenAuth,
  activeRoom,
  onRoomChange,
  onLaunchMultiplayer,
}: SocialModalProps) {
  const { user, profile, authReady, effectiveLevel } = useAuth();
  const [tab, setTab] = useState<'friends' | 'multiplayer'>('friends');
  const [friendCodeInput, setFriendCodeInput] = useState('');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [selectedMap, setSelectedMap] = useState<MapId>('alpenglow-pass');
  const [selectedMode, setSelectedMode] = useState<Exclude<RaceMode, 'solo'>>('versus');
  const [requests, setRequests] = useState<FriendRequestDoc[]>([]);
  const [friends, setFriends] = useState<FriendshipDoc[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const uid = user?.uid;

  useEffect(() => {
    if (!open || !authReady || !uid) return;
    const unsubReqs = subscribeIncomingFriendRequests(uid, setRequests);
    const unsubFriends = subscribeFriendships(uid, setFriends);
    return () => {
      unsubReqs();
      unsubFriends();
    };
  }, [open, authReady, uid]);

  if (!open) return null;

  const handleCopy = async (label: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopied(label);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      setStatusMsg(`Code: ${val}`);
    }
  };

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const res = await sendFriendRequestByCode(profile, friendCodeInput);
      if (res.ok) {
        setStatusMsg(res.message);
        setFriendCodeInput('');
      } else {
        setErrorMsg(res.message);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send request.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRoom = async () => {
    if (!profile) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const room = await createRaceRoom(profile.uid, selectedMap, selectedMode);
      onRoomChange(room);
      setTab('multiplayer');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create room.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const { room, error } = await joinRaceRoomByCode(roomCodeInput, profile.uid);
      if (error || !room) {
        setErrorMsg(error || 'Unable to join room.');
      } else {
        onRoomChange(room);
        setRoomCodeInput('');
        setTab('multiplayer');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to join room.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartRoom = async () => {
    if (!activeRoom || !profile || activeRoom.hostUid !== profile.uid) return;
    setBusy(true);
    try {
      await updateRaceRoom(activeRoom.id, {
        status: 'racing',
        startTimeMs: Date.now() + 3000,
      });
      onLaunchMultiplayer({ ...activeRoom, status: 'racing' });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to start multiplayer race.');
    } finally {
      setBusy(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (!activeRoom || !profile) return;
    await leaveRaceRoom(activeRoom.id, profile.uid);
    onRoomChange(null);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#0f0910]/82 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Friends and Multiplayer"
    >
      <div className="relative flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-white/15 bg-[#1a1119] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <span className="text-[10px] font-semibold tracking-[0.14em] text-[#f5b26b] uppercase">
              Online Paddock
            </span>
            <h2 className="font-display text-xl font-extrabold text-[#fff6ec]">
              Friends &amp; Multiplayer
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close social dialog"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#261a24] text-[#e6d5c6] hover:bg-[#342431]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {!user || !profile ? (
          <div className="p-6 text-center">
            <Users className="mx-auto h-10 w-10 text-[#f5b26b]/85" />
            <h3 className="font-display mt-3 text-lg font-bold text-[#fff6ec]">
              Sign In to Race With Friends
            </h3>
            <p className="mt-1.5 text-sm text-[#d9c4b0]/80">
              Create a free email account to get your Friend Code, add drivers, save XP across devices, and host live Versus or Co-op rooms.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuth();
              }}
              className="font-display mt-5 min-h-[44px] rounded-lg bg-[#d96926] px-6 py-2.5 text-sm font-bold tracking-[0.08em] text-[#fffaf5] uppercase hover:bg-[#ea7a32]"
            >
              Sign Up / Sign In
            </button>
          </div>
        ) : (
          <div className="flex flex-1 flex-col overflow-y-auto p-6">
            <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#120b11] p-1">
              <button
                type="button"
                onClick={() => setTab('friends')}
                className={`inline-flex items-center justify-center gap-2 rounded-md py-2 text-xs font-bold uppercase tracking-[0.08em] transition-colors ${
                  tab === 'friends' ? 'bg-[#d96926] text-[#fffaf5]' : 'text-[#d9c4b0]/80 hover:text-white'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>Friends ({friends.length})</span>
                {requests.length > 0 && (
                  <span className="rounded bg-[#f5b26b] px-1.5 text-[10px] text-[#1a1119]">
                    {requests.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setTab('multiplayer')}
                className={`inline-flex items-center justify-center gap-2 rounded-md py-2 text-xs font-bold uppercase tracking-[0.08em] transition-colors ${
                  tab === 'multiplayer'
                    ? 'bg-[#d96926] text-[#fffaf5]'
                    : 'text-[#d9c4b0]/80 hover:text-white'
                }`}
              >
                <Swords className="h-3.5 w-3.5" />
                <span>Race Room</span>
              </button>
            </div>

            {errorMsg && (
              <div className="mt-3 rounded-lg border border-red-400/35 bg-red-950/65 px-3 py-2 text-xs text-red-100">
                {errorMsg}
              </div>
            )}
            {statusMsg && (
              <div className="mt-3 rounded-lg border border-emerald-400/35 bg-emerald-950/60 px-3 py-2 text-xs text-emerald-100">
                {statusMsg}
              </div>
            )}

            {tab === 'friends' ? (
              <div className="mt-4 flex flex-col gap-4">
                <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#130c12] px-4 py-3">
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#d9c4b0]/70">
                      Your Friend Code
                    </div>
                    <div className="font-display text-lg font-extrabold tracking-[0.16em] text-[#f5b26b]">
                      {profile.friendCode}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy('friend', profile.friendCode)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/12 bg-[#251923] px-3 py-1.5 text-xs font-semibold text-[#f4e6d8] hover:bg-[#332230]"
                  >
                    {copied === 'friend' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copied === 'friend' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                <form onSubmit={handleAddFriend} className="flex gap-2">
                  <input
                    type="text"
                    value={friendCodeInput}
                    onChange={(e) => setFriendCodeInput(e.target.value.toUpperCase())}
                    placeholder="Enter friend code (e.g. A7K2P9M4)"
                    maxLength={12}
                    className="flex-1 rounded-lg border border-white/14 bg-[#120b11] px-3 py-2.5 text-sm uppercase tracking-wider text-[#fff6ec] placeholder:normal-case placeholder:tracking-normal placeholder:text-[#a89385]/60 focus:border-[#f5b26b] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busy || friendCodeInput.trim().length < 6}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#d96926] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#fffaf5] hover:bg-[#ea7a32] disabled:opacity-50"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>Add</span>
                  </button>
                </form>

                {requests.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#f5b26b]">
                      Incoming Requests
                    </span>
                    {requests.map((req) => (
                      <div
                        key={req.id}
                        className="flex items-center justify-between rounded-lg border border-[#f5b26b]/30 bg-[#261a1e] px-3.5 py-2.5"
                      >
                        <span className="text-sm font-semibold text-[#fff6ec]">{req.fromName}</span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => void respondToFriendRequest(req, true)}
                            className="rounded-md bg-emerald-600 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-500"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={() => void respondToFriendRequest(req, false)}
                            className="rounded-md border border-white/14 bg-[#31212c] px-3 py-1 text-xs text-[#e6d5c6] hover:bg-[#3f2a39]"
                          >
                            Decline
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-col gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#d9c4b0]/75">
                    Your Friends
                  </span>
                  {friends.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-white/12 px-4 py-5 text-center text-xs text-[#d9c4b0]/70">
                      Share your Friend Code above to add friends and race together.
                    </div>
                  ) : (
                    friends.map((f) => {
                      const friendUid = f.members.find((m) => m !== profile.uid) ?? '';
                      const friendName = f.memberNames[friendUid] ?? 'Driver';
                      return (
                        <div
                          key={f.id}
                          className="flex items-center justify-between rounded-lg border border-white/10 bg-[#130c12] px-3.5 py-2.5"
                        >
                          <span className="text-sm font-medium text-[#fff6ec]">{friendName}</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setTab('multiplayer')}
                              className="rounded-md border border-[#f5b26b]/35 bg-[#2a1d19] px-2.5 py-1 text-[11px] font-semibold text-[#f5b26b] hover:bg-[#382620]"
                            >
                              Invite
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${friendName}`}
                              onClick={() => void removeFriendship(f.id)}
                              className="rounded-md p-1.5 text-[#d9c4b0]/60 hover:bg-red-950/60 hover:text-red-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-4 flex flex-col gap-4">
                {activeRoom ? (
                  <div className="flex flex-col gap-3 rounded-lg border border-[#f5b26b]/35 bg-[#21151d] p-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#f5b26b]">
                          {activeRoom.mode === 'versus' ? 'Head-to-Head Versus' : 'Co-op Team vs AI'}
                        </span>
                        <div className="font-display text-lg font-extrabold text-[#fff6ec]">
                          Room · {activeRoom.inviteCode}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy('room', activeRoom.inviteCode)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#2e1e29] px-3 py-1.5 text-xs font-semibold text-[#fff6ec]"
                      >
                        {copied === 'room' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copied === 'room' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>

                    <div className="text-xs text-[#d9c4b0]/85">
                      Track: <strong className="text-[#fff6ec]">{TRACK_MAPS.find((m) => m.id === activeRoom.mapId)?.name}</strong> · Drivers: <strong className="text-[#f5b26b]">{activeRoom.memberUids.length}/4</strong>
                    </div>

                    <div className="text-[11px] text-[#d9c4b0]/75">
                      Share room code <strong>{activeRoom.inviteCode}</strong> with friends so they can join before you start.
                    </div>

                    <div className="mt-1 flex gap-2">
                      {activeRoom.hostUid === profile.uid ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleStartRoom}
                          className="font-display inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#d96926] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#fffaf5] hover:bg-[#ea7a32]"
                        >
                          <Flag className="h-4 w-4" />
                          <span>Start Race</span>
                        </button>
                      ) : (
                        <div className="flex flex-1 items-center justify-center rounded-lg bg-[#140d13] px-3 py-2.5 text-xs text-[#f5b26b]">
                          Waiting for host to start...
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={handleLeaveRoom}
                        className="rounded-lg border border-white/14 bg-[#2c1e29] px-4 py-2 text-xs font-semibold text-[#e6d5c6] hover:bg-[#3a2635]"
                      >
                        Leave
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="rounded-lg border border-white/10 bg-[#130c12] p-4">
                      <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#f5b26b]">
                        Host New Room
                      </span>
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedMode('versus')}
                          className={`flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors ${
                            selectedMode === 'versus'
                              ? 'border-[#f5b26b] bg-[#2c1b1d] text-[#fff6ec]'
                              : 'border-white/12 bg-[#1a1119] text-[#d9c4b0]/80'
                          }`}
                        >
                          <span className="font-display text-xs font-bold uppercase">Versus</span>
                          <span className="text-[10px] opacity-80">Race against friends</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedMode('coop')}
                          className={`flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors ${
                            selectedMode === 'coop'
                              ? 'border-[#38bdf8] bg-[#13222e] text-[#fff6ec]'
                              : 'border-white/12 bg-[#1a1119] text-[#d9c4b0]/80'
                          }`}
                        >
                          <span className="font-display text-xs font-bold uppercase">Co-op</span>
                          <span className="text-[10px] opacity-80">Team up vs AI pack</span>
                        </button>
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-1.5">
                        {TRACK_MAPS.map((m) => {
                          const unlocked = isMapUnlocked(m, effectiveLevel);
                          const active = selectedMap === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              disabled={!unlocked}
                              onClick={() => setSelectedMap(m.id)}
                              className={`rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors disabled:opacity-45 ${
                                active
                                  ? 'border-[#f5b26b] bg-[#2a191b] text-[#fff6ec]'
                                  : 'border-white/10 bg-[#1a1119] text-[#d9c4b0]/80'
                              }`}
                            >
                              <div className="font-semibold">{m.name}</div>
                              <div className="text-[9px] text-[#f5b26b]">
                                {unlocked ? m.difficulty : `Unlocks Lv.${m.unlockLevel}`}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleCreateRoom}
                        className="font-display mt-3 min-h-[42px] w-full rounded-lg bg-[#d96926] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#fffaf5] hover:bg-[#ea7a32]"
                      >
                        Create Lobby
                      </button>
                    </div>

                    <form onSubmit={handleJoinRoom} className="flex gap-2">
                      <input
                        type="text"
                        value={roomCodeInput}
                        onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                        placeholder="Join with 6-char room code"
                        maxLength={8}
                        className="flex-1 rounded-lg border border-white/14 bg-[#120b11] px-3 py-2.5 text-sm uppercase tracking-wider text-[#fff6ec] placeholder:normal-case placeholder:tracking-normal placeholder:text-[#a89385]/60 focus:border-[#f5b26b] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={busy || roomCodeInput.trim().length < 6}
                        className="rounded-lg border border-white/16 bg-[#2c1e29] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#fff6ec] hover:bg-[#3a2736] disabled:opacity-50"
                      >
                        Join
                      </button>
                    </form>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
