import React, { useState } from 'react';
import { Mail, Lock, User as UserIcon, X, LogOut, CheckCircle2 } from 'lucide-react';
import { formatAuthError, useAuth } from '../firebase/authContext';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  initialMode?: 'signup' | 'signin';
}

export function AuthModal({ open, onClose, initialMode = 'signup' }: AuthModalProps) {
  const { user, profile, signUpWithEmail, signInWithEmail, signInWithGoogle, resetPassword, signOutUser } =
    useAuth();
  const [mode, setMode] = useState<'signup' | 'signin' | 'reset'>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      if (mode === 'signup') {
        if (displayName.trim().length < 2) {
          setError('Please enter a driver name (at least 2 characters).');
          setSubmitting(false);
          return;
        }
        await signUpWithEmail(email, password, displayName);
        onClose();
      } else if (mode === 'signin') {
        await signInWithEmail(email, password);
        onClose();
      } else {
        await resetPassword(email);
        setNotice('Password reset link sent. Check your inbox.');
      }
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
      onClose();
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#0f0910]/82 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Account"
    >
      <div className="relative w-full max-w-md rounded-xl border border-white/15 bg-[#1a1119] p-6 shadow-2xl">
        <button
          type="button"
          aria-label="Close account dialog"
          onClick={onClose}
          className="absolute top-4 right-4 flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#261a24] text-[#e6d5c6] transition-colors hover:bg-[#342431]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        {user && profile ? (
          <div className="flex flex-col gap-4 pt-1">
            <div>
              <span className="text-[11px] font-semibold tracking-[0.14em] text-[#f5b26b] uppercase">
                Signed In Driver
              </span>
              <h2 className="font-display mt-1 text-2xl font-extrabold text-[#fff6ec]">
                {profile.displayName}
              </h2>
              <p className="mt-0.5 text-xs text-[#d9c4b0]/80">{user.email}</p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 rounded-lg border border-white/10 bg-[#130c12] p-3 text-center">
              <div>
                <div className="text-[10px] uppercase tracking-[0.12em] text-[#d9c4b0]/70">Level</div>
                <div className="font-display text-xl font-extrabold text-[#f5b26b] tabular-nums">
                  {profile.level}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-[0.12em] text-[#d9c4b0]/70">XP</div>
                <div className="font-display text-xl font-extrabold text-[#fff6ec] tabular-nums">
                  {profile.xp}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-[0.12em] text-[#d9c4b0]/70">Wins</div>
                <div className="font-display text-xl font-extrabold text-[#fff6ec] tabular-nums">
                  {profile.wins}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#231722] px-3.5 py-2.5 text-sm">
              <span className="text-[#d9c4b0]/85">Friend Code</span>
              <span className="font-display font-bold tracking-[0.14em] text-[#f5b26b]">
                {profile.friendCode}
              </span>
            </div>

            <button
              type="button"
              onClick={async () => {
                await signOutUser();
                onClose();
              }}
              className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-[#2a1c28] px-4 py-2 text-sm font-semibold text-[#f4e6d8] transition-colors hover:bg-[#3a2535]"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        ) : (
          <div>
            <span className="text-[11px] font-semibold tracking-[0.14em] text-[#f5b26b] uppercase">
              Save Progress · Unlock Cars · Race Friends
            </span>
            <h2 className="font-display mt-1 text-2xl font-extrabold tracking-wide text-[#fff6ec]">
              {mode === 'signup' ? 'Create Driver Account' : mode === 'signin' ? 'Welcome Back' : 'Reset Password'}
            </h2>

            {mode !== 'reset' && (
              <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-lg bg-[#120b11] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setError(null);
                    setNotice(null);
                  }}
                  className={`rounded-md py-2 text-xs font-bold tracking-[0.08em] uppercase transition-colors ${
                    mode === 'signup'
                      ? 'bg-[#d96926] text-[#fffaf5]'
                      : 'text-[#d9c4b0]/80 hover:text-white'
                  }`}
                >
                  Sign Up
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setError(null);
                    setNotice(null);
                  }}
                  className={`rounded-md py-2 text-xs font-bold tracking-[0.08em] uppercase transition-colors ${
                    mode === 'signin'
                      ? 'bg-[#d96926] text-[#fffaf5]'
                      : 'text-[#d9c4b0]/80 hover:text-white'
                  }`}
                >
                  Sign In
                </button>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3">
              {mode === 'signup' && (
                <label className="flex flex-col gap-1 text-xs text-[#e6d5c6]">
                  <span className="font-medium uppercase tracking-[0.1em] text-[#d9c4b0]/80">
                    Driver Name
                  </span>
                  <div className="relative">
                    <UserIcon className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[#f5b26b]/70" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={24}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. ApexRunner"
                      className="w-full rounded-lg border border-white/14 bg-[#120b11] py-2.5 pr-3 pl-9 text-sm text-[#fff6ec] placeholder:text-[#a89385]/60 focus:border-[#f5b26b] focus:outline-none"
                    />
                  </div>
                </label>
              )}

              <label className="flex flex-col gap-1 text-xs text-[#e6d5c6]">
                <span className="font-medium uppercase tracking-[0.1em] text-[#d9c4b0]/80">
                  Email
                </span>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[#f5b26b]/70" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="driver@example.com"
                    className="w-full rounded-lg border border-white/14 bg-[#120b11] py-2.5 pr-3 pl-9 text-sm text-[#fff6ec] placeholder:text-[#a89385]/60 focus:border-[#f5b26b] focus:outline-none"
                  />
                </div>
              </label>

              {mode !== 'reset' && (
                <label className="flex flex-col gap-1 text-xs text-[#e6d5c6]">
                  <span className="font-medium uppercase tracking-[0.1em] text-[#d9c4b0]/80">
                    Password
                  </span>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[#f5b26b]/70" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full rounded-lg border border-white/14 bg-[#120b11] py-2.5 pr-3 pl-9 text-sm text-[#fff6ec] placeholder:text-[#a89385]/60 focus:border-[#f5b26b] focus:outline-none"
                    />
                  </div>
                </label>
              )}

              {error && (
                <div className="rounded-lg border border-red-400/35 bg-red-950/65 px-3 py-2 text-xs text-red-100">
                  {error}
                </div>
              )}

              {notice && (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-400/35 bg-emerald-950/60 px-3 py-2 text-xs text-emerald-100">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{notice}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="font-display mt-1 min-h-[44px] w-full rounded-lg bg-[#d96926] px-4 py-2.5 text-sm font-bold tracking-[0.08em] text-[#fffaf5] uppercase transition-colors hover:bg-[#ea7a32] disabled:opacity-60"
              >
                {submitting
                  ? 'Please wait...'
                  : mode === 'signup'
                    ? 'Create Account'
                    : mode === 'signin'
                      ? 'Sign In'
                      : 'Send Reset Email'}
              </button>
            </form>

            {mode === 'signin' && (
              <button
                type="button"
                onClick={() => {
                  setMode('reset');
                  setError(null);
                }}
                className="mt-2 w-full text-center text-xs text-[#f5b26b]/85 hover:text-[#f5b26b]"
              >
                Forgot password?
              </button>
            )}

            {mode === 'reset' && (
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setNotice(null);
                }}
                className="mt-2 w-full text-center text-xs text-[#f5b26b]/85 hover:text-[#f5b26b]"
              >
                Back to Sign In
              </button>
            )}

            <div className="my-4 flex items-center gap-3 text-[10px] uppercase tracking-[0.14em] text-[#b8a293]/60">
              <div className="h-px flex-1 bg-white/10" />
              <span>or</span>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={handleGoogle}
              className="min-h-[42px] w-full rounded-lg border border-white/15 bg-[#241822] px-4 py-2 text-xs font-semibold text-[#f4e6d8] transition-colors hover:bg-[#31212f] disabled:opacity-60"
            >
              Continue with Google
            </button>

            <button
              type="button"
              onClick={onClose}
              className="mt-2 w-full py-1.5 text-center text-xs text-[#d9c4b0]/70 hover:text-white"
            >
              Continue as Guest
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
