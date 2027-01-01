import React, { useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Download,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  Upload,
  User as UserIcon,
  X,
  CheckCircle2,
  Coins,
} from 'lucide-react';
import { formatAuthError, useAuth } from '../firebase/authContext';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  initialMode?: 'signup' | 'signin' | 'cloud';
}

export function AuthModal({ open, onClose, initialMode = 'signup' }: AuthModalProps) {
  const {
    accountMode,
    displayName: activeName,
    friendCode,
    coins,
    effectiveXp,
    effectiveLevel,
    effectiveWins,
    localAccount,
    localAccounts,
    user,
    profile,
    createLocalAccount,
    signInLocalAccount,
    switchToGuest,
    exportSaveCode,
    importSaveCode,
    signUpWithEmail,
    signInWithEmail,
    resetPassword,
    signOutUser,
  } = useAuth();

  const [tab, setTab] = useState<'quick' | 'backup' | 'cloud'>(
    initialMode === 'cloud' ? 'cloud' : 'quick',
  );
  const [quickMode, setQuickMode] = useState<'create' | 'signin'>(
    initialMode === 'signin' ? 'signin' : 'create',
  );
  const [cloudMode, setCloudMode] = useState<'signup' | 'signin' | 'reset'>('signup');

  const [driverName, setDriverName] = useState('');
  const [quickPassword, setQuickPassword] = useState('');
  const [backupInput, setBackupInput] = useState('');
  const [exportedCode, setExportedCode] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  const [email, setEmail] = useState('');
  const [cloudPassword, setCloudPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!open) return null;

  const clearFeedback = () => {
    setError(null);
    setNotice(null);
  };

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setSubmitting(true);
    try {
      const res =
        quickMode === 'create'
          ? await createLocalAccount(driverName, quickPassword)
          : await signInLocalAccount(driverName, quickPassword);
      if (!res.ok) {
        setError(res.error ?? 'Could not open driver account.');
      } else {
        setDriverName('');
        setQuickPassword('');
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleExport = () => {
    clearFeedback();
    const code = exportSaveCode();
    setExportedCode(code);
    navigator.clipboard?.writeText(code).then(
      () => {
        setCopiedCode(true);
        setNotice('Backup code copied! Store it safely to restore on any device.');
        window.setTimeout(() => setCopiedCode(false), 2000);
      },
      () => {
        setNotice('Backup code generated below. Select and copy it.');
      },
    );
  };

  const handleImport = (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const res = importSaveCode(backupInput);
    if (res.ok) {
      setBackupInput('');
      setNotice(res.message);
    } else {
      setError(res.message);
    }
  };

  const handleCloudSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setSubmitting(true);
    try {
      if (cloudMode === 'signup') {
        if (driverName.trim().length < 2) {
          setError('Please enter a driver name (at least 2 characters).');
          setSubmitting(false);
          return;
        }
        await signUpWithEmail(email, cloudPassword, driverName);
        setNotice('Cloud Sync connected!');
        onClose();
      } else if (cloudMode === 'signin') {
        await signInWithEmail(email, cloudPassword);
        setNotice('Signed in to Cloud Sync!');
        onClose();
      } else {
        await resetPassword(email);
        setNotice('Password reset link sent.');
      }
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#060508]/88 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Driver Account"
    >
      <div className="relative flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-xl border border-white/12 bg-[#0d0b10] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-white/10 bg-[#131018] px-5 py-4">
          <div>
            <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.14em] text-[#fbbf24] uppercase">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Works Offline Everywhere · No Errors</span>
            </div>
            <h2 className="font-display mt-1 text-xl font-extrabold tracking-wide text-[#f8fafc]">
              {accountMode === 'guest' ? 'Driver Account' : activeName}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close account dialog"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#1b1622] text-[#cbd5e1] transition-colors hover:bg-[#272030]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Active Profile Stats Bar */}
        <div className="grid grid-cols-4 gap-2 border-b border-white/10 bg-[#0f0c14] px-5 py-3 text-center">
          <div>
            <div className="text-[9px] font-semibold tracking-[0.12em] text-[#94a3b8] uppercase">Coins</div>
            <div className="font-display flex items-center justify-center gap-1 text-sm font-extrabold text-[#fbbf24] tabular-nums">
              <Coins className="h-3 w-3" aria-hidden="true" />
              {coins}
            </div>
          </div>
          <div>
            <div className="text-[9px] font-semibold tracking-[0.12em] text-[#94a3b8] uppercase">XP</div>
            <div className="font-display text-sm font-extrabold text-[#38bdf8] tabular-nums">{effectiveXp}</div>
          </div>
          <div>
            <div className="text-[9px] font-semibold tracking-[0.12em] text-[#94a3b8] uppercase">Rank</div>
            <div className="font-display text-sm font-extrabold text-[#f8fafc] tabular-nums">Lv.{effectiveLevel}</div>
          </div>
          <div>
            <div className="text-[9px] font-semibold tracking-[0.12em] text-[#94a3b8] uppercase">Wins</div>
            <div className="font-display text-sm font-extrabold text-[#f8fafc] tabular-nums">{effectiveWins}</div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-3 gap-1 border-b border-white/10 bg-[#0a080d] p-1.5">
          <button
            type="button"
            onClick={() => {
              setTab('quick');
              clearFeedback();
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-[11px] font-bold tracking-[0.06em] uppercase transition-colors ${
              tab === 'quick'
                ? 'bg-[#f59e0b] text-[#0b090d]'
                : 'text-[#94a3b8] hover:text-white'
            }`}
          >
            <UserIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Quick</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('backup');
              clearFeedback();
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-[11px] font-bold tracking-[0.06em] uppercase transition-colors ${
              tab === 'backup'
                ? 'bg-[#f59e0b] text-[#0b090d]'
                : 'text-[#94a3b8] hover:text-white'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Backup</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('cloud');
              clearFeedback();
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-[11px] font-bold tracking-[0.06em] uppercase transition-colors ${
              tab === 'cloud'
                ? 'bg-[#38bdf8] text-[#07121c]'
                : 'text-[#94a3b8] hover:text-white'
            }`}
          >
            <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Cloud</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {error && (
            <div className="mb-3 rounded-lg border border-red-400/35 bg-red-950/65 px-3 py-2 text-xs text-red-100">
              {error}
            </div>
          )}
          {notice && (
            <div className="mb-3 flex items-center gap-2 rounded-lg border border-emerald-400/35 bg-emerald-950/60 px-3 py-2 text-xs text-emerald-100">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{notice}</span>
            </div>
          )}

          {tab === 'quick' && (
            <div className="flex flex-col gap-3.5">
              <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#14101a] px-3.5 py-2.5 text-xs">
                <span className="text-[#94a3b8]">Friend Code</span>
                <span className="font-display font-bold tracking-[0.14em] text-[#fbbf24]">
                  {friendCode}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#15111c] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setQuickMode('create');
                    clearFeedback();
                  }}
                  className={`rounded py-1.5 text-[11px] font-bold tracking-wider uppercase ${
                    quickMode === 'create'
                      ? 'bg-[#2a2234] text-[#fbbf24]'
                      : 'text-[#94a3b8] hover:text-white'
                  }`}
                >
                  New Driver
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickMode('signin');
                    clearFeedback();
                  }}
                  className={`rounded py-1.5 text-[11px] font-bold tracking-wider uppercase ${
                    quickMode === 'signin'
                      ? 'bg-[#2a2234] text-[#fbbf24]'
                      : 'text-[#94a3b8] hover:text-white'
                  }`}
                >
                  Switch Driver
                </button>
              </div>

              <form onSubmit={handleQuickSubmit} className="flex flex-col gap-3">
                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[10px] font-semibold tracking-[0.1em] text-[#94a3b8] uppercase">
                    Driver Name
                  </span>
                  <div className="relative">
                    <UserIcon className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[#fbbf24]/70" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={24}
                      value={driverName}
                      onChange={(e) => setDriverName(e.target.value)}
                      placeholder="e.g. AryaSpeed"
                      className="w-full rounded-lg border border-white/12 bg-[#16121d] py-2.5 pr-3 pl-9 text-sm text-[#f8fafc] placeholder:text-[#64748b] focus:border-[#f59e0b] focus:outline-none"
                    />
                  </div>
                </label>

                <label className="flex flex-col gap-1 text-xs">
                  <span className="text-[10px] font-semibold tracking-[0.1em] text-[#94a3b8] uppercase">
                    Password <span className="normal-case text-[#64748b]">(optional)</span>
                  </span>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[#fbbf24]/70" />
                    <input
                      type="password"
                      value={quickPassword}
                      onChange={(e) => setQuickPassword(e.target.value)}
                      placeholder={
                        quickMode === 'create'
                          ? 'Leave blank for instant sign-in'
                          : 'Enter password if set'
                      }
                      className="w-full rounded-lg border border-white/12 bg-[#16121d] py-2.5 pr-3 pl-9 text-sm text-[#f8fafc] placeholder:text-[#64748b] focus:border-[#f59e0b] focus:outline-none"
                    />
                  </div>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="font-display min-h-[44px] w-full rounded-lg bg-[#f59e0b] px-4 py-2.5 text-sm font-extrabold tracking-[0.08em] text-[#0b090d] uppercase transition-colors hover:bg-[#fbbf24] disabled:opacity-60"
                >
                  {submitting
                    ? 'Saving...'
                    : quickMode === 'create'
                      ? 'Create Driver Account'
                      : 'Sign In to Driver'}
                </button>
              </form>

              <p className="text-[11px] leading-relaxed text-[#94a3b8]">
                Saved directly on your device — works in Iran and everywhere without Google, email verification, or domain errors. Your current coins and XP carry over automatically.
              </p>

              {localAccounts.length > 0 && (
                <div className="mt-1 flex flex-col gap-1.5 border-t border-white/10 pt-3">
                  <span className="text-[10px] font-bold tracking-[0.12em] text-[#94a3b8] uppercase">
                    Saved On This Device
                  </span>
                  {localAccounts.map((acc) => {
                    const isCurrent = localAccount?.id === acc.id;
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => {
                          if (acc.hasPassword) {
                            setQuickMode('signin');
                            setDriverName(acc.displayName);
                            clearFeedback();
                          } else {
                            void signInLocalAccount(acc.displayName).then(() => onClose());
                          }
                        }}
                        className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                          isCurrent
                            ? 'border-[#f59e0b]/60 bg-[#231b12] text-[#fde68a]'
                            : 'border-white/10 bg-[#14101a] text-[#e2e8f0] hover:border-white/25'
                        }`}
                      >
                        <span className="font-semibold">
                          {acc.displayName} {acc.hasPassword ? '🔒' : ''}
                        </span>
                        <span className="text-[11px] text-[#94a3b8] tabular-nums">
                          {acc.coins}c · {acc.xp} XP
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {localAccount && (
                <button
                  type="button"
                  onClick={() => {
                    switchToGuest();
                    onClose();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#16121d] py-2 text-xs font-semibold text-[#cbd5e1] hover:bg-[#211b2a]"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Switch Back to Guest</span>
                </button>
              )}
            </div>
          )}

          {tab === 'backup' && (
            <div className="flex flex-col gap-4">
              <div className="rounded-lg border border-white/10 bg-[#14101a] p-3.5">
                <div className="flex items-center gap-2 text-xs font-bold text-[#f8fafc]">
                  <Download className="h-4 w-4 text-[#fbbf24]" aria-hidden="true" />
                  <span>Export Save Code</span>
                </div>
                <p className="mt-1 text-[11px] text-[#94a3b8]">
                  Copy this code to move your coins, XP, bought cars, difficulty wins, and friends to another phone or PC.
                </p>
                <button
                  type="button"
                  onClick={handleExport}
                  className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#fbbf24]/40 bg-[#231b11] py-2 text-xs font-bold text-[#fbbf24] hover:bg-[#2e2315]"
                >
                  {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedCode ? 'Copied Backup Code!' : 'Generate & Copy Backup Code'}</span>
                </button>
                {exportedCode && (
                  <textarea
                    readOnly
                    value={exportedCode}
                    rows={3}
                    aria-label="Exported save code"
                    className="mt-2.5 w-full rounded-md border border-white/10 bg-[#0b090e] p-2 font-mono text-[10px] text-[#cbd5e1]"
                  />
                )}
              </div>

              <form onSubmit={handleImport} className="rounded-lg border border-white/10 bg-[#14101a] p-3.5">
                <div className="flex items-center gap-2 text-xs font-bold text-[#f8fafc]">
                  <Upload className="h-4 w-4 text-[#38bdf8]" aria-hidden="true" />
                  <span>Restore From Save Code</span>
                </div>
                <textarea
                  value={backupInput}
                  onChange={(e) => setBackupInput(e.target.value)}
                  rows={3}
                  placeholder="Paste your AGP2-... save code here"
                  className="mt-2.5 w-full rounded-md border border-white/12 bg-[#0b090e] p-2 font-mono text-[11px] text-[#f8fafc] placeholder:text-[#64748b] focus:border-[#38bdf8] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={backupInput.trim().length < 10}
                  className="mt-2.5 w-full rounded-lg bg-[#38bdf8] py-2 text-xs font-extrabold tracking-wider text-[#07121c] uppercase hover:bg-[#7dd3fc] disabled:opacity-45"
                >
                  Restore Progress
                </button>
              </form>
            </div>
          )}

          {tab === 'cloud' && (
            <div className="flex flex-col gap-3">
              <div className="rounded-lg border border-[#38bdf8]/25 bg-[#0f1a24] px-3 py-2 text-[11px] text-[#bae6fd]">
                Optional — only needed for live online multiplayer rooms. Your local Driver Account already saves everything offline with no errors.
              </div>

              {user && profile ? (
                <div className="flex flex-col gap-3 rounded-lg border border-white/10 bg-[#14101a] p-4">
                  <div className="text-xs text-[#94a3b8]">Connected Cloud Account</div>
                  <div className="font-display text-lg font-bold text-[#f8fafc]">{profile.displayName}</div>
                  <div className="text-xs text-[#38bdf8]">{user.email}</div>
                  <button
                    type="button"
                    onClick={async () => {
                      await signOutUser();
                      setNotice('Disconnected from Cloud Sync.');
                    }}
                    className="mt-1 inline-flex items-center justify-center gap-2 rounded-lg border border-white/12 bg-[#1c1624] py-2 text-xs font-semibold text-[#e2e8f0] hover:bg-[#2a2135]"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sign Out of Cloud</span>
                  </button>
                </div>
              ) : (
                <>
                  {cloudMode !== 'reset' && (
                    <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#15111c] p-1">
                      <button
                        type="button"
                        onClick={() => {
                          setCloudMode('signup');
                          clearFeedback();
                        }}
                        className={`rounded py-1.5 text-[11px] font-bold uppercase ${
                          cloudMode === 'signup' ? 'bg-[#38bdf8] text-[#07121c]' : 'text-[#94a3b8]'
                        }`}
                      >
                        Cloud Sign Up
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCloudMode('signin');
                          clearFeedback();
                        }}
                        className={`rounded py-1.5 text-[11px] font-bold uppercase ${
                          cloudMode === 'signin' ? 'bg-[#38bdf8] text-[#07121c]' : 'text-[#94a3b8]'
                        }`}
                      >
                        Cloud Sign In
                      </button>
                    </div>
                  )}

                  <form onSubmit={handleCloudSubmit} className="flex flex-col gap-3">
                    {cloudMode === 'signup' && (
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={24}
                        value={driverName}
                        onChange={(e) => setDriverName(e.target.value)}
                        placeholder="Driver Name"
                        className="w-full rounded-lg border border-white/12 bg-[#16121d] px-3 py-2.5 text-sm text-[#f8fafc] placeholder:text-[#64748b] focus:border-[#38bdf8] focus:outline-none"
                      />
                    )}
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Email address"
                      className="w-full rounded-lg border border-white/12 bg-[#16121d] px-3 py-2.5 text-sm text-[#f8fafc] placeholder:text-[#64748b] focus:border-[#38bdf8] focus:outline-none"
                    />
                    {cloudMode !== 'reset' && (
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={cloudPassword}
                        onChange={(e) => setCloudPassword(e.target.value)}
                        placeholder="Password (min 6 chars)"
                        className="w-full rounded-lg border border-white/12 bg-[#16121d] px-3 py-2.5 text-sm text-[#f8fafc] placeholder:text-[#64748b] focus:border-[#38bdf8] focus:outline-none"
                      />
                    )}
                    <button
                      type="submit"
                      disabled={submitting}
                      className="font-display min-h-[42px] w-full rounded-lg bg-[#38bdf8] py-2 text-xs font-extrabold tracking-wider text-[#07121c] uppercase hover:bg-[#7dd3fc] disabled:opacity-60"
                    >
                      {submitting
                        ? 'Connecting...'
                        : cloudMode === 'signup'
                          ? 'Enable Cloud Sync'
                          : cloudMode === 'signin'
                            ? 'Sign In to Cloud'
                            : 'Send Reset Link'}
                    </button>
                  </form>

                  <button
                    type="button"
                    onClick={() => setCloudMode(cloudMode === 'reset' ? 'signin' : 'reset')}
                    className="text-center text-xs text-[#7dd3fc] hover:text-white"
                  >
                    {cloudMode === 'reset' ? 'Back to Sign In' : 'Forgot password?'}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
