import React, { useEffect, useState } from 'react';
import {
  Check,
  Cloud,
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
  onOpenAuth: (mode?: 'signup' | 'signin' | 'cloud') => void;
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
  const {
    user,
    profile,
    authReady,
    effectiveXp,
    friendCode,
    localFriends,
    addLocalFriend,
    removeLocalFriend,
  } = useAuth();

  const [tab, setTab] = useState<'friends' | 'multiplayer'>('friends');
  const [friendNameInput, setFriendNameInput] = useState('');
  const [friendCodeInput, setFriendCodeInput] = useState('');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [selectedMap, setSelectedMap] = useState<MapId>('alpenglow-pass');
  const [selectedMode, setSelectedMode] = useState<Exclude<RaceMode, 'solo'>>('versus');
  const [requests, setRequests] = useState<FriendRequestDoc[]>([]);
  const [cloudFriends, setCloudFriends] = useState<FriendshipDoc[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const uid = user?.uid;

  useEffect(() => {
    if (!open || !authReady || !uid) return;
    const unsubReqs = subscribeIncomingFriendRequests(uid, setRequests);
    const unsubFriends = subscribeFriendships(uid, setCloudFriends);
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
    setErrorMsg(null);
    setStatusMsg(null);

    // If cloud signed in and input looks like an 8-char friend code, try cloud first
    if (profile && !friendNameInput.trim() && friendCodeInput.trim().length >= 6) {
      setBusy(true);
      try {
        const res = await sendFriendRequestByCode(profile, friendCodeInput);
        if (res.ok) {
          setStatusMsg(res.message);
          setFriendCodeInput('');
          return;
        }
      } catch {
        // fall through to local friend add
      } finally {
        setBusy(false);
      }
    }

    const res = addLocalFriend(friendNameInput || friendCodeInput, friendCodeInput);
    if (res.ok) {
      setStatusMsg(res.message);
      setFriendNameInput('');
      setFriendCodeInput('');
    } else {
      setErrorMsg(res.message);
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

  const totalFriends = localFriends.length + cloudFriends.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#060508]/88 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Friends and Multiplayer"
    >
      <div className="relative flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-white/12 bg-[#0d0b10] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 bg-[#131018] px-5 py-4">
          <div>
            <span className="text-[10px] font-bold tracking-[0.14em] text-[#fbbf24] uppercase">
              Paddock &amp; Lobbies
            </span>
            <h2 className="font-display text-xl font-extrabold text-[#f8fafc]">
              Friends &amp; Race Rooms
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close social dialog"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#1b1622] text-[#cbd5e1] hover:bg-[#272030]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-1 flex-col overflow-y-auto p-5">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#15111c] p-1">
            <button
              type="button"
              onClick={() => {
                setTab('friends');
                setErrorMsg(null);
              }}
              className={`inline-flex items-center justify-center gap-2 rounded-md py-2 text-xs font-bold tracking-[0.08em] uppercase transition-colors ${
                tab === 'friends' ? 'bg-[#f59e0b] text-[#0b090d]' : 'text-[#94a3b8] hover:text-white'
              }`}
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Friends ({totalFriends})</span>
              {requests.length > 0 && (
                <span className="rounded bg-[#0b090d] px-1.5 text-[10px] text-[#fbbf24]">
                  {requests.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('multiplayer');
                setErrorMsg(null);
              }}
              className={`inline-flex items-center justify-center gap-2 rounded-md py-2 text-xs font-bold tracking-[0.08em] uppercase transition-colors ${
                tab === 'multiplayer'
                  ? 'bg-[#38bdf8] text-[#07121c]'
                  : 'text-[#94a3b8] hover:text-white'
              }`}
            >
              <Swords className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Online Room</span>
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
              <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#14101a] px-4 py-3">
                <div>
                  <div className="text-[10px] font-semibold tracking-[0.12em] text-[#94a3b8] uppercase">
                    Your Friend Code
                  </div>
                  <div className="font-display text-lg font-extrabold tracking-[0.16em] text-[#fbbf24]">
                    {friendCode}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy('friend', friendCode)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-white/12 bg-[#1f1928] px-3 py-1.5 text-xs font-semibold text-[#f8fafc] hover:bg-[#2a2236]"
                >
                  {copied === 'friend' ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copied === 'friend' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <form onSubmit={handleAddFriend} className="flex flex-col gap-2">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={friendNameInput}
                    onChange={(e) => setFriendNameInput(e.target.value)}
                    placeholder="Friend name (e.g. RezaGT)"
                    maxLength={24}
                    className="rounded-lg border border-white/12 bg-[#16121d] px-3 py-2.5 text-sm text-[#f8fafc] placeholder:text-[#64748b] focus:border-[#f59e0b] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={friendCodeInput}
                    onChange={(e) => setFriendCodeInput(e.target.value.toUpperCase())}
                    placeholder="Code (optional)"
                    maxLength={12}
                    className="rounded-lg border border-white/12 bg-[#16121d] px-3 py-2.5 text-sm tracking-wider text-[#f8fafc] uppercase placeholder:normal-case placeholder:tracking-normal placeholder:text-[#64748b] focus:border-[#f59e0b] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || (friendNameInput.trim().length < 2 && friendCodeInput.trim().length < 6)}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[#f59e0b] px-4 py-2 text-xs font-extrabold tracking-wider text-[#0b090d] uppercase hover:bg-[#fbbf24] disabled:opacity-45"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Friend</span>
                </button>
              </form>

              {requests.length > 0 && (
                <div className="flex flex-col gap-2">
                  <span className="text-[10px] font-bold tracking-[0.14em] text-[#fbbf24] uppercase">
                    Incoming Online Requests
                  </span>
                  {requests.map((req) => (
                    <div
                      key={req.id}
                      className="flex items-center justify-between rounded-lg border border-[#fbbf24]/30 bg-[#1e1814] px-3.5 py-2.5"
                    >
                      <span className="text-sm font-semibold text-[#f8fafc]">{req.fromName}</span>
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
                          className="rounded-md border border-white/14 bg-[#261f30] px-3 py-1 text-xs text-[#e2e8f0]"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-col gap-2">
                <span className="text-[10px] font-bold tracking-[0.14em] text-[#94a3b8] uppercase">
                  Friends List
                </span>
                {totalFriends === 0 ? (
                  <div className="rounded-lg border border-dashed border-white/12 px-4 py-5 text-center text-xs text-[#94a3b8]">
                    Add friends by name or code above — works offline right away.
                  </div>
                ) : (
                  <>
                    {localFriends.map((f) => (
                      <div
                        key={f.id}
                        className="flex items-center justify-between rounded-lg border border-white/10 bg-[#14101a] px-3.5 py-2.5"
                      >
                        <div>
                          <div className="text-sm font-semibold text-[#f8fafc]">{f.name}</div>
                          <div className="text-[10px] tracking-wider text-[#94a3b8]">{f.code}</div>
                        </div>
                        <button
                          type="button"
                          aria-label={`Remove ${f.name}`}
                          onClick={() => removeLocalFriend(f.id)}
                          className="rounded-md p-1.5 text-[#94a3b8] hover:bg-red-950/60 hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                    {cloudFriends.map((f) => {
                      const friendUid = f.members.find((m) => m !== profile?.uid) ?? '';
                      const friendName = f.memberNames[friendUid] ?? 'Driver';
                      return (
                        <div
                          key={f.id}
                          className="flex items-center justify-between rounded-lg border border-[#38bdf8]/25 bg-[#101922] px-3.5 py-2.5"
                        >
                          <div className="flex items-center gap-2">
                            <span className="h-2 w-2 rounded-full bg-emerald-400" />
                            <span className="text-sm font-semibold text-[#f8fafc]">{friendName}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setTab('multiplayer')}
                              className="rounded-md border border-[#38bdf8]/40 bg-[#152836] px-2.5 py-1 text-[11px] font-semibold text-[#7dd3fc]"
                            >
                              Invite
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${friendName}`}
                              onClick={() => void removeFriendship(f.id)}
                              className="rounded-md p-1.5 text-[#94a3b8] hover:bg-red-950/60 hover:text-red-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
            </div>
          ) : !user || !profile ? (
            <div className="mt-4 flex flex-col items-center rounded-xl border border-[#38bdf8]/25 bg-[#0f1822] p-6 text-center">
              <Cloud className="h-10 w-10 text-[#38bdf8]" aria-hidden="true" />
              <h3 className="font-display mt-3 text-lg font-bold text-[#f8fafc]">
                Optional Cloud Sync Needed For Live Rooms
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#94a3b8]">
                Solo races, Coins, XP unlocks, garage purchases, Difficulty 1–20, and your Friends List all work offline with zero setup. Connect optional Cloud Sync only if you want real-time internet race rooms.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth('cloud');
                }}
                className="font-display mt-4 min-h-[42px] rounded-lg bg-[#38bdf8] px-5 py-2 text-xs font-extrabold tracking-wider text-[#07121c] uppercase hover:bg-[#7dd3fc]"
              >
                Open Cloud Sync
              </button>
            </div>
          ) : (
            <div className="mt-4 flex flex-col gap-4">
              {activeRoom ? (
                <div className="flex flex-col gap-3 rounded-lg border border-[#38bdf8]/35 bg-[#101a24] p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-bold tracking-[0.14em] text-[#38bdf8] uppercase">
                        {activeRoom.mode === 'versus' ? 'Head-to-Head Versus' : 'Co-op Team vs AI'}
                      </span>
                      <div className="font-display text-lg font-extrabold text-[#f8fafc]">
                        Room · {activeRoom.inviteCode}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy('room', activeRoom.inviteCode)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#182735] px-3 py-1.5 text-xs font-semibold text-[#f8fafc]"
                    >
                      {copied === 'room' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copied === 'room' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <div className="text-xs text-[#cbd5e1]">
                    Track:{' '}
                    <strong className="text-[#f8fafc]">
                      {TRACK_MAPS.find((m) => m.id === activeRoom.mapId)?.name}
                    </strong>{' '}
                    · Drivers:{' '}
                    <strong className="text-[#fbbf24]">{activeRoom.memberUids.length}/4</strong>
                  </div>
                  <div className="flex gap-2">
                    {activeRoom.hostUid === profile.uid ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleStartRoom}
                        className="font-display inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#f59e0b] px-4 py-2 text-xs font-extrabold tracking-wider text-[#0b090d] uppercase hover:bg-[#fbbf24]"
                      >
                        <Flag className="h-4 w-4" aria-hidden="true" />
                        <span>Start Race</span>
                      </button>
                    ) : (
                      <div className="flex flex-1 items-center justify-center rounded-lg bg-[#0c131a] px-3 py-2.5 text-xs text-[#38bdf8]">
                        Waiting for host to start...
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={handleLeaveRoom}
                      className="rounded-lg border border-white/14 bg-[#1c1624] px-4 py-2 text-xs font-semibold text-[#e2e8f0]"
                    >
                      Leave
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="rounded-lg border border-white/10 bg-[#14101a] p-4">
                    <span className="text-[10px] font-bold tracking-[0.14em] text-[#38bdf8] uppercase">
                      Host New Room
                    </span>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedMode('versus')}
                        className={`flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors ${
                          selectedMode === 'versus'
                            ? 'border-[#f59e0b] bg-[#241b11] text-[#f8fafc]'
                            : 'border-white/10 bg-[#191420] text-[#94a3b8]'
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
                            ? 'border-[#38bdf8] bg-[#10202d] text-[#f8fafc]'
                            : 'border-white/10 bg-[#191420] text-[#94a3b8]'
                        }`}
                      >
                        <span className="font-display text-xs font-bold uppercase">Co-op</span>
                        <span className="text-[10px] opacity-80">Team up vs AI pack</span>
                      </button>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-1.5">
                      {TRACK_MAPS.map((m) => {
                        const unlocked = isMapUnlocked(m, effectiveXp);
                        const active = selectedMap === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            disabled={!unlocked}
                            onClick={() => setSelectedMap(m.id)}
                            className={`rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors disabled:opacity-40 ${
                              active
                                ? 'border-[#38bdf8] bg-[#132534] text-[#f8fafc]'
                                : 'border-white/10 bg-[#191420] text-[#94a3b8]'
                            }`}
                          >
                            <div className="font-semibold">{m.name}</div>
                            <div className="text-[9px] text-[#38bdf8]">
                              {unlocked ? m.lengthLabel : `${m.unlockXp} XP`}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleCreateRoom}
                      className="font-display mt-3 min-h-[42px] w-full rounded-lg bg-[#38bdf8] px-4 py-2 text-xs font-extrabold tracking-wider text-[#07121c] uppercase hover:bg-[#7dd3fc]"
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
                      className="flex-1 rounded-lg border border-white/12 bg-[#16121d] px-3 py-2.5 text-sm tracking-wider text-[#f8fafc] uppercase placeholder:normal-case placeholder:tracking-normal placeholder:text-[#64748b] focus:border-[#38bdf8] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={busy || roomCodeInput.trim().length < 6}
                      className="rounded-lg border border-white/14 bg-[#211b2a] px-4 py-2 text-xs font-bold tracking-wider text-[#f8fafc] uppercase disabled:opacity-45"
                    >
                      Join
                    </button>
                  </form>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
